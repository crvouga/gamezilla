import { describe, expect, test } from 'bun:test';
import { spawnSync } from 'node:child_process';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, resolve } from 'node:path';
import { liveScreenPaths } from '@apps/product-ts/live-screen-paths';
import {
  writeFeatureStubs,
  writeSloStubs,
} from '@apps/product-ts/scripts/health';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { removeTree } from '@pkgs/fs-server-ts/remove-tree';
import { parseFeature } from '@pkgs/gherkin-shared-ts/parse';
import {
  bindingIssues,
  checkObjectiveSpec,
} from '@pkgs/openslo-shared-ts/check';
import { parseOpenSlo } from '@pkgs/openslo-shared-ts/parse';
import {
  objectiveSpecStem,
  objectivesBinding,
} from '@pkgs/openslo-shared-ts/registry';
import { slashPath } from '@pkgs/os-shared-ts/slash-path';
import type { Environment } from './health';
import {
  allSpecs,
  BROWSER_FREE_FEATURES,
  HOST_LIMITS,
  healthLanes,
  healthTestArguments,
  healthTestEnvironment,
  hostSkips,
  laneRuns,
  lanesStatus,
  parseCli,
  RELEASE_JOURNEYS,
  scopedSpecs,
  selectSpecs,
  targetEnv,
} from './health';
import type { StackManifest } from './manifest';
import { RELEASE_ENVIRONMENT, releaseSpecs } from './release-selection';

const REPO_ROOT = resolve(import.meta.dir, '../../..');

type StringRecord = Readonly<Record<string, string>>;

type PackageJson = {
  readonly scripts: StringRecord;
  readonly devDependencies: StringRecord;
};

function isStringRecord(value: unknown): value is StringRecord {
  return (
    typeof value === 'object' &&
    value !== null &&
    Object.values(value).every((item) => typeof item === 'string')
  );
}

function isPackageJson(value: unknown): value is PackageJson {
  return (
    typeof value === 'object' &&
    value !== null &&
    'scripts' in value &&
    isStringRecord(value.scripts) &&
    'devDependencies' in value &&
    isStringRecord(value.devDependencies)
  );
}

function readPackageJson(path: string): PackageJson {
  const parsed: unknown = JSON.parse(readFileSync(path, 'utf8'));
  if (!isPackageJson(parsed))
    throw new TypeError(`${path} has no scripts or devDependencies records`);
  return parsed;
}

const PRODUCTION: Environment = {
  production: true,
  observability: true,
  deployment: true,
};
const STANDARD: Environment = {
  production: false,
  observability: true,
  deployment: true,
};

// regression: release-smoke-requires-production
test('the configured pre-deploy smoke selects features the isolated stack can run', () => {
  const manifest = readPackageJson(
    join(REPO_ROOT, 'apps/product-ts/package.json')
  );
  const cli = parseCli(
    present(
      manifest.scripts['test:release-journeys:critical'],
      'the release-journeys critical script'
    ).split(' ')
  );
  expect(cli.specPaths.length).toBeGreaterThan(0);
  expect(selectSpecs({ all: releaseSpecs(), cli }).ok).toBe(true);
  expect(
    selectSpecs({
      all: releaseSpecs(),
      cli: parseCli(['specs/journeys/critical-journeys.feature']),
    }).ok
  ).toBe(false);
});

// regression: deploy-missing-multiplayer-release-journeys
// regression: deploy-health-escaped-pull-request
test('the release bundle checks every health journey the localhost stack can run', () => {
  const paths = releaseSpecs().map((path) =>
    slashPath(relative(REPO_ROOT, path))
  );
  expect(paths).toContain('specs/runtime/reopen-sokoban-position.feature');
  expect(paths).toContain('specs/journeys/chess-puzzle-history.feature');
  expect(paths).toContain('specs/journeys/connect-four-game.feature');
  expect(paths).toContain('specs/journeys/multiplayer-game.feature');
  expect(paths).toContain('specs/journeys/game-session.feature');
  expect(paths).toContain('specs/journeys/join-and-offline.feature');
  expect(paths).toContain('specs/connect-four/connect-four-health.feature');
  expect(paths).toContain('specs/journeys/battleship-game.feature');
  expect(paths).toContain('specs/battleship/battleship-health.feature');
});

test('a health spec stays out of the release bundle only for something the localhost stack lacks', () => {
  const left = allSpecs()
    .filter((path) => path.endsWith('.feature'))
    .filter((path) => !releaseSpecs().includes(path));
  expect(left.length).toBeGreaterThan(0);
  for (const path of left) {
    const uri = slashPath(relative(REPO_ROOT, path));
    const limit = HOST_LIMITS.find(
      (entry) => entry.feature === uri && entry.scenario === undefined
    );
    expect(
      limit,
      `${uri} is left out of the release bundle without a reason`
    ).toBeDefined();
    expect(RELEASE_ENVIRONMENT[limit?.needs ?? 'deployment']).toBe(false);
    expect(limit?.why.length).toBeGreaterThan(0);
  }
});

// regression: live-connect-four-journey-unbound
test('the live entry binds the literal Connect Four journey steps', () => {
  const result = spawnSync(
    process.execPath,
    [
      '-e',
      `
    await import('./tests/steps/live-index.ts');
    const { matchStep } = await import('@pkgs/gherkin-shared-ts/registry');
    for (const text of [
      'Alice and Bob play Connect Four from fresh devices',
      'Alice and Bob see the same completed Connect Four game'
    ]) {
      if (matchStep(text).kind !== 'match') throw new Error('unbound: ' + text);
    }
  `,
    ],
    { cwd: resolve(import.meta.dir, '..'), encoding: 'utf8' }
  );
  expect(result.status, result.stdout + result.stderr).toBe(0);
});

function assertJourneyBindings(entry: 'live' | 'release'): void {
  const dir = mkdtempSync(join(tmpdir(), 'release-step-registration-'));
  const manifest = join(dir, 'manifest.json');
  writeFileSync(
    manifest,
    JSON.stringify({
      webOrigin: 'https://web.example.invalid',
      apiOrigin: 'https://api.example.invalid',
      billingOrigin: 'https://billing.example.invalid',
      idpOrigins: {
        google: 'https://google.example.invalid',
        apple: 'https://apple.example.invalid',
      },
    } satisfies Pick<
      StackManifest,
      'webOrigin' | 'apiOrigin' | 'billingOrigin' | 'idpOrigins'
    >)
  );
  try {
    const steps = [
      'specs/journeys/battleship-game.feature',
      'specs/journeys/quoridor-game.feature',
      'specs/battleship/battleship-health.feature',
      'specs/quoridor/quoridor-health.feature',
    ].flatMap((path) => {
      const feature = parseFeature(
        readFileSync(join(REPO_ROOT, path), 'utf8'),
        path
      );
      const texts = feature.scenarios.flatMap((scenario) =>
        scenario.steps.map((step) => step.text)
      );
      expect(texts.length, path).toBeGreaterThan(0);
      return texts;
    });
    const result = spawnSync(
      process.execPath,
      [
        '-e',
        `
  await import('./tests/steps/${entry}-index.ts');
  if (typeof document !== 'undefined') throw new Error('local DOM harness loaded');
  const { matchStep } = await import('@pkgs/gherkin-shared-ts/registry');
  const missing = process.argv.slice(1).filter((text) => matchStep(text).kind !== 'match');
  if (missing.length > 0) throw new Error('unbound: ' + missing.join('\\n'));
`,
        ...steps,
      ],
      {
        cwd: resolve(import.meta.dir, '..'),
        encoding: 'utf8',
        env: { ...process.env, LOCALHOST_STACK_MANIFEST: manifest },
      }
    );
    expect(result.status, result.stdout + result.stderr).toBe(0);
  } finally {
    removeTree(dir, { whenLocked: 'leave' });
  }
}

// regression: quoridor-health-binding-spec-drift
// regression: live-quoridor-journey-unbound
test('the live entry binds the Battleship and Quoridor journey and health steps', () => {
  assertJourneyBindings('live');
});

// regression: release-step-manifest-missing-idp
test('the release entry binds the Battleship and Quoridor journey and health steps', () => {
  assertJourneyBindings('release');
});

// regression: deploy-health-stale-foundation-secrets
test('health uses the post-foundation database and monitor credentials', () => {
  const liveDatabase = 'postgresql://after-foundation.example.invalid/postgres';
  const env = healthTestEnvironment({
    environment: 'prd',
    tags: '',
    vars: {
      DATABASE_URL: 'postgresql://before-foundation.example.invalid/postgres',
      SYNTHETIC_MONITOR_TOKEN: 'before-foundation',
      BUN_CHROME_PATH: '/chrome',
    },
    secrets: new Map([
      ['DATABASE_URL', liveDatabase],
      ['SYNTHETIC_MONITOR_TOKEN', 'after-foundation'],
    ]),
  });
  expect(env['DATABASE_URL']).toBe(liveDatabase);
  expect(env['SYNTHETIC_MONITOR_TOKEN']).toBe('after-foundation');
  expect(env['BUN_CHROME_PATH']).toBe('/chrome');
  expect(env['SECRETS_ENV']).toBe('prd');
});

// regression: health-stale-spec-bridge-paths
test('health generates feature and objective stubs with resolvable declared bridges', () => {
  const stubDir = mkdtempSync(join(tmpdir(), 'health-spec-bridges-'));
  const dirs = { stubDir, reportDir: join(stubDir, 'report') };
  try {
    const featureStubs = writeFeatureStubs(
      STANDARD,
      [join(REPO_ROOT, 'specs/runtime/serving-people.feature')],
      dirs
    );
    const objectiveStubs = writeSloStubs(
      [join(REPO_ROOT, 'specs/runtime/availability.openslo.yaml')],
      dirs,
      'prd'
    );
    expect(
      readFileSync(
        resolve(import.meta.dir, '..', objectiveStubs[0] ?? ''),
        'utf8'
      )
    ).toContain('environment: "prd"');
    const manifest = readPackageJson(join(import.meta.dir, '../package.json'));
    for (const [stubs, packageName] of [
      [featureStubs, '@pkgs/gherkin-server-ts'],
      [objectiveStubs, '@pkgs/openslo-server-ts'],
    ] as const) {
      expect(stubs).toHaveLength(1);
      const source = readFileSync(
        resolve(import.meta.dir, '..', stubs[0] ?? ''),
        'utf8'
      );
      expect(source).toContain(
        JSON.stringify(
          Bun.resolveSync(`${packageName}/bun-test`, import.meta.dir)
        )
      );
      expect(manifest.devDependencies[packageName]).toBe('workspace:*');
    }
  } finally {
    removeTree(stubDir, { whenLocked: 'leave' });
  }
});

// regression: game-session-journey-parameter-registration
test('health loads its live entry and constructs the real S3 transport', () => {
  // regression: health-solid-preload-after-imports
  // regression: health-browser-conditions-break-s3
  // regression: health-environment-name-not-forwarded
  const fixture = resolve(
    import.meta.dir,
    '../.cache/health-loader-regression.test.ts'
  );
  mkdirSync(resolve(import.meta.dir, '../.cache'), { recursive: true });
  writeFileSync(
    fixture,
    "import '../tests/steps/index';\nimport { createS3ObjectStore } from '@pkgs/object-store-s3-server-ts/impl-s3';\nimport { expect, test } from 'bun:test';\ntest('live entry and S3 transport load', () => {\n  expect(process.env['SECRETS_ENV']).toBe('dev');\n  expect(createS3ObjectStore({ endpoint: 'http://127.0.0.1:1', bucket: 'health-loader', region: 'us-east-1', accessKeyId: 'local', secretAccessKey: 'local', rootPrefix: 'health-loader/', http: { fetch: async () => { throw new Error('constructing a transport cannot request HTTP'); } } })).toBeDefined();\n});\n"
  );
  try {
    const result = spawnSync(
      process.execPath,
      healthTestArguments(parseCli([]), [fixture]),
      {
        cwd: resolve(import.meta.dir, '..'),
        encoding: 'utf8',
        env: healthTestEnvironment({
          environment: 'dev',
          tags: '',
          vars: { ...process.env, SECRETS_ENV: undefined },
          secrets: new Map(),
        }),
      }
    );
    expect({
      code: result.status,
      output: result.stdout + result.stderr,
    }).toMatchObject({ code: 0 });
  } finally {
    rmSync(fixture);
  }
});

// regression: health-solid-preload-order
// regression: health-journeys-share-monitor-account
test('live health runs server adapters without the local DOM harness conditions', () => {
  const stub = '.cache/spec-live/runtime-stored-files.feature.test.ts';
  const args = healthTestArguments(parseCli(['--bail']), [stub]);
  expect(args).toEqual([
    'test',
    '--timeout',
    '900000',
    '--max-concurrency',
    '1',
    '--bail',
    stub,
  ]);
  const health = readFileSync(join(import.meta.dir, 'health.ts'), 'utf8');
  expect(health).toContain("'tests/steps/live-index.ts'");
});

// regression: health-reopen-screens-unexpanded-lingui-macro
test('the live reopening journey lists the app screens without the local DOM harness', async () => {
  const paths = await liveScreenPaths();
  expect(paths).toContain('/');
  expect(paths.filter((path) => path.includes(':'))).toEqual([]);
}, 120_000);

// regression: health-journeys-share-monitor-account
test('live feature files use one runner for the shared monitor', () => {
  const dir = mkdtempSync(join(tmpdir(), 'health-monitor-'));
  const runners = join(dir, 'runners.txt');
  const fixtures = ['host-space', 'join-from-link'].map((scenario) => {
    const file = join(dir, `${scenario}.test.ts`);
    writeFileSync(
      file,
      `
import { test } from 'bun:test';
import { appendFileSync } from 'node:fs';
test(${JSON.stringify(scenario)}, async () => {
  appendFileSync(${JSON.stringify(runners)}, String(process.pid) + '\\n');
  for (let turn = 0; turn < 500_000; turn++) await Promise.resolve();
});
`
    );
    return file;
  });
  try {
    const result = spawnSync(
      process.execPath,
      healthTestArguments(parseCli([]), fixtures),
      { encoding: 'utf8' }
    );
    expect(result.status, result.stdout + result.stderr).toBe(0);
    expect(result.stderr).toContain('2 pass');
    const processes = readFileSync(runners, 'utf8').trim().split('\n');
    expect(processes).toHaveLength(2);
    expect(new Set(processes).size).toBe(1);
  } finally {
    removeTree(dir, { whenLocked: 'leave' });
  }
});

// regression: health-serial-lanes-over-budget
describe('the browser-free lane runs beside the journeys', () => {
  const uri = (path: string) => slashPath(relative(REPO_ROOT, path));

  test('every browser-free feature is a live feature outside the journeys', () => {
    const live = allSpecs().map(uri);
    for (const feature of BROWSER_FREE_FEATURES) {
      expect(live).toContain(feature);
      expect(feature.startsWith('specs/journeys/')).toBe(false);
    }
  });

  test('the Tempo and OpenTofu waits leave the serial browser lane', () => {
    const lanes = healthLanes(
      allSpecs().filter((path) => path.endsWith('.feature'))
    );
    const browserFree = lanes.browserFree.map(uri);
    expect(browserFree).toContain('specs/profile/finding-a-person.feature');
    expect(browserFree).toContain('specs/runtime/declared-environment.feature');
    const browser = lanes.browser.map(uri);
    expect(browser).toContain('specs/journeys/numberlink-packs.feature');
    expect(browser).toContain('specs/battleship/battleship-health.feature');
    expect(browser.filter((path) => browserFree.includes(path))).toEqual([]);
  });

  test('only the browser-free lane forbids a browser', () => {
    const lane = (browser?: boolean) =>
      healthTestEnvironment({
        environment: 'dev',
        tags: '',
        vars: {},
        secrets: new Map(),
        ...(browser === undefined ? {} : { browser }),
      })['LIVE_BROWSER'];
    expect(lane(false)).toBe('0');
    expect(lane(true)).toBeUndefined();
    expect(lane()).toBeUndefined();
  });

  test('a browser-free scenario that reaches for a device fails by name', async () => {
    const { browserFreeJourney } = await import('../tests/steps/live-world');
    expect(() => browserFreeJourney().open).toThrow('BROWSER_FREE_FEATURES');
  });

  test('the journeys share one process; each browser-free feature runs alone', () => {
    expect(laneRuns({ browser: ['a', 'b'], browserFree: ['c', 'd'] })).toEqual([
      { stubs: ['a', 'b'], browser: true },
      { stubs: ['c'], browser: false },
      { stubs: ['d'], browser: false },
    ]);
    expect(laneRuns({ browser: [], browserFree: ['c'] })).toEqual([
      { stubs: ['c'], browser: false },
    ]);
  });

  test('the run fails when either lane fails', () => {
    expect(lanesStatus([0, 0])).toBe(0);
    expect(lanesStatus([0, 2])).toBe(2);
    expect(lanesStatus([1, 0])).toBe(1);
    expect(lanesStatus([null, 0])).toBe(1);
  });
});

describe('health host limits', () => {
  test('a production environment runs every scenario', () => {
    for (const limit of HOST_LIMITS) {
      expect(hostSkips(PRODUCTION, limit.feature)).toEqual({
        wholeFeature: false,
        scenarios: [],
      });
    }
  });

  test('critical journeys and live payments run only in production', () => {
    expect(
      hostSkips(STANDARD, 'specs/journeys/critical-journeys.feature')
        .wholeFeature
    ).toBe(true);
    expect(hostSkips(STANDARD, 'specs/billing/payments.feature')).toEqual({
      wholeFeature: false,
      scenarios: ['People can pay for Plus in production'],
    });
    expect(hostSkips(STANDARD, 'specs/spaces/spaces.feature')).toEqual({
      wholeFeature: false,
      scenarios: [],
    });
  });

  test('every environment proves its sign-ins return home; only production asks Google', () => {
    expect(hostSkips(STANDARD, 'specs/auth/sign-in.feature')).toEqual({
      wholeFeature: false,
      scenarios: ['Google agrees to send people back after they sign in'],
    });
    expect(hostSkips(PRODUCTION, 'specs/auth/sign-in.feature')).toEqual({
      wholeFeature: false,
      scenarios: [],
    });
  });

  test('request-record scenarios follow the environment', () => {
    expect(
      hostSkips(
        { ...PRODUCTION, observability: false },
        'specs/runtime/request-records.feature'
      ).wholeFeature
    ).toBe(true);
    expect(
      hostSkips(
        { ...PRODUCTION, observability: false },
        'specs/profile/finding-a-person.feature'
      ).wholeFeature
    ).toBe(true);
  });

  test('every limit names a feature and scenario that exist', () => {
    for (const limit of HOST_LIMITS) {
      const source = readFileSync(join(REPO_ROOT, limit.feature), 'utf8');
      const names = parseFeature(source, limit.feature).scenarios.map(
        (s) => s.name
      );
      expect(names.length).toBeGreaterThan(0);
      if (limit.scenario !== undefined) expect(names).toContain(limit.scenario);
    }
  });
});

describe('health runs features, health --objectives runs objectives', () => {
  const feature = join(REPO_ROOT, 'specs/runtime/serving-people.feature');
  const objective = join(REPO_ROOT, 'specs/runtime/availability.openslo.yaml');
  const journeys = join(REPO_ROOT, 'specs/journeys/critical-journeys.feature');
  const all = [feature, objective, journeys];
  const select = (argv: readonly string[]) =>
    selectSpecs({ all, cli: parseCli(argv) });

  test('a plain run checks every feature and no objective', () => {
    expect(select([])).toEqual({
      ok: true,
      specs: [feature, journeys],
    });
  });

  test('an objectives run checks every objective and no feature', () => {
    expect(select(['--objectives'])).toEqual({ ok: true, specs: [objective] });
  });

  test("a named spec must be of the run's kind", () => {
    expect(select(['specs/runtime/availability.openslo.yaml'])).toEqual({
      ok: false,
      error:
        'specs/runtime/availability.openslo.yaml is an objective file: run it with --objectives',
    });
    expect(
      select(['--objectives', 'specs/runtime/serving-people.feature'])
    ).toEqual({
      ok: false,
      error: 'specs/runtime/serving-people.feature is not an objective file',
    });
    expect(
      select(['--objectives', 'specs/runtime/availability.openslo.yaml'])
    ).toEqual({ ok: true, specs: [objective] });
  });

  test('objectives take no tags, and named specs must be live', () => {
    expect(select(['--objectives', '--tags', '@synthetic']).ok).toBe(false);
    expect(select(['specs/games/puzzle-play.feature']).ok).toBe(false);
  });
});

describe('synthetic discovery', () => {
  const uri = (path: string) => slashPath(relative(REPO_ROOT, path));

  test('a live run sees journeys, every synthetic feature, and the live objective', () => {
    const specs = allSpecs().map(uri);
    expect(specs).toContain('specs/journeys/critical-journeys.feature');
    expect(specs).toContain('specs/runtime/reaching-the-app.feature');
    expect(specs).toContain('specs/auth/sign-in.feature');
    expect(specs).toContain('specs/billing/payments.feature');
    expect(specs).toContain('specs/spaces/spaces.feature');
    expect(specs).toContain('specs/spaces/live-updates.feature');
    expect(specs).toContain('specs/profile/finding-a-person.feature');
    expect(specs).toContain('specs/runtime/availability.openslo.yaml');
    expect(specs).toContain('specs/runtime/request-success.openslo.yaml');
    expect(specs).toContain('specs/runtime/request-speed.openslo.yaml');
    expect(specs.some((path) => path.startsWith('specs/health/'))).toBe(false);
  });

  test('--synthetic keeps tagged features and drops journeys and objectives', () => {
    const specs = scopedSpecs(parseCli(['--synthetic'])).map(uri);
    expect(specs).toContain('specs/runtime/serving-people.feature');
    expect(specs).not.toContain('specs/journeys/critical-journeys.feature');
    expect(specs).not.toContain('specs/runtime/availability.openslo.yaml');
    expect(specs.every((path) => path.endsWith('.feature'))).toBe(true);
  });

  // regression: release-runs-full-multiplayer-games
  test('Release checks live service probes and critical journeys while Health retains full games and infrastructure drift', () => {
    const release = scopedSpecs(parseCli(['--release'])).map(uri);
    const hourly = scopedSpecs(parseCli([])).map(uri);
    for (const path of release) expect(hourly).toContain(path);
    for (const path of [
      ...RELEASE_JOURNEYS,
      'specs/runtime/reaching-the-app.feature',
      'specs/spaces/live-updates.feature',
      'specs/billing/payments.feature',
    ])
      expect(release).toContain(path);
    for (const path of [
      'specs/battleship/battleship-health.feature',
      'specs/connect-four/connect-four-health.feature',
      'specs/quoridor/quoridor-health.feature',
      'specs/runtime/declared-environment.feature',
    ]) {
      expect(hourly).toContain(path);
      expect(release).not.toContain(path);
    }
  });

  test('target aliases and the synthetic flag', () => {
    expect(targetEnv('dev')).toBe('dev');
    expect(targetEnv('test')).toBe('dev');
    expect(targetEnv('prd')).toBe('prd');
    expect(targetEnv('production')).toBe('prd');
    expect(targetEnv('staging')).toBeNull();
    expect(parseCli(['--synthetic', '--target', 'production'])).toMatchObject({
      synthetic: true,
      objectives: false,
      target: 'production',
    });
    expect(parseCli(['--target=test']).target).toBe('test');
  });
});

// regression: health-ui-step-loader-order
test('live health avoids local UI steps while local specs preload the macro loader', () => {
  const local = readFileSync(
    join(import.meta.dir, '../tests/steps/index.ts'),
    'utf8'
  );
  const developer = readFileSync(
    join(import.meta.dir, '../tests/steps/developer-world.ts'),
    'utf8'
  );
  const live = readFileSync(
    join(import.meta.dir, '../tests/steps/live-index.ts'),
    'utf8'
  );
  expect(
    developer.indexOf("import '@pkgs/bun-test-solid-client-ts/preload'")
  ).toBeLessThan(developer.indexOf('import { openHarness }'));
  expect(local).toContain("import './live-index'");
  expect(live).toContain('useLiveWorld()');
  expect(live).not.toContain('@pkgs/bun-test-solid-client-ts/preload');
  expect(live).not.toContain('@libs/harness-ts/');
});

describe('the live objectives', () => {
  const objectives = () =>
    allSpecs().filter((path) => path.endsWith('.openslo.yaml'));

  test('each has a binding that measures exactly its indicators', async () => {
    await import('./../tests/openslo/index');
    expect(objectives().length).toBeGreaterThanOrEqual(3);
    for (const path of objectives()) {
      const parsed = parseOpenSlo(readFileSync(path, 'utf8'));
      if (!parsed.ok) throw new Error(parsed.issues.join('\n'));
      expect(
        bindingIssues(parsed.doc, objectivesBinding(objectiveSpecStem(path)))
      ).toEqual([]);
    }
  });

  test('a deployment whose metrics cannot be read fails every objective by name, never passes', async () => {
    await import('./../tests/openslo/index');
    const names = [
      'OBS_PROMETHEUS_URL',
      'OBS_PROMETHEUS_USER',
      'OBS_TEMPO_TOKEN',
    ] as const;
    const kept = names.map((name) => [name, process.env[name]] as const);
    for (const name of names) delete process.env[name];
    try {
      for (const stem of ['request-success', 'request-speed']) {
        const path = join(REPO_ROOT, `specs/runtime/${stem}.openslo.yaml`);
        const checked = await checkObjectiveSpec({
          text: readFileSync(path, 'utf8'),
          binding: objectivesBinding(stem),
        });
        expect(checked.issues).toEqual([]);
        expect(checked.results.length).toBeGreaterThan(0);
        for (const result of checked.results) {
          expect(result.evaluation.met).toBe(false);
          expect(result.evaluation.detail).toContain(
            'OBS_PROMETHEUS_URL, OBS_PROMETHEUS_USER, OBS_TEMPO_TOKEN are not set'
          );
        }
      }
    } finally {
      for (const [name, value] of kept) {
        if (value !== undefined) process.env[name] = value;
      }
    }
  });
});
