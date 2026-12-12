import { expect, test } from 'bun:test';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { present } from '@pkgs/assert-root-shared-ts/present';
import {
  type JsonRecord,
  jsonField,
  jsonRecordField,
  jsonString,
  requiredNumber,
  requiredString,
} from './json-fields';
import { readRootTurbo, readTurboTasks } from './turbo-config';
import { NIGHTLY_SUITES } from './verify-profile';

const root = join(import.meta.dirname, '../../..');
const SETUP_ACTION = '.github/actions/setup/action.yml';
const NIGHTLY_ADMISSION = 'verify-nightly-admission';

function text(value: unknown, key: string): string {
  return jsonString(jsonField(value, key)) ?? '';
}

function withOf(step: unknown): JsonRecord | undefined {
  return jsonRecordField(step, 'with');
}

function listField(value: unknown, key: string): readonly unknown[] {
  const list = jsonField(value, key);
  if (!Array.isArray(list)) throw new TypeError(`expected a list at ${key}`);
  return list;
}

function setupSteps(source: string): readonly unknown[] {
  return listField(jsonField(Bun.YAML.parse(source), 'runs'), 'steps');
}

function jobSteps(workflow: unknown, job: string): readonly unknown[] {
  return listField(jsonField(jsonField(workflow, 'jobs'), job), 'steps');
}

function nightlyWorkflow(): unknown {
  return Bun.YAML.parse(
    readFileSync(join(root, '.github/workflows/verify-nightly.yml'), 'utf8')
  );
}

function stringsOf(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string')
    : [];
}

// regression: nightly-random-missing-conftest
// regression: nightly-random-missing-opentofu
test.each(['conftest', 'opentofu'])(
  'the random suite installs %s for policy properties',
  (tool) => {
    const workflow = Bun.YAML.parse(
      readFileSync(join(root, '.github/workflows/verify-nightly.yml'), 'utf8')
    );
    expect(workflow).toMatchObject({
      jobs: {
        'verify-nightly-random': {
          steps: expect.arrayContaining([
            expect.objectContaining({
              uses: './.github/actions/setup',
              with: expect.objectContaining({
                tools: expect.stringMatching(
                  new RegExp('(?:^|\\s)' + tool + '(?:\\s|$)')
                ),
              }),
            }),
          ]),
        },
      },
    });
  }
);

// regression: nightly-random-nested-worker-contention
test('randomized suites own the runner one worker pool at a time', () => {
  const random = jobSteps(nightlyWorkflow(), 'verify-nightly-random').find(
    (step) => text(step, 'name') === 'verify-nightly:random'
  );
  const env = jsonRecordField(random, 'env');
  expect(jsonField(env, 'TURBO_CONCURRENCY')).toBe('1');
  expect(jsonField(env, 'PBT_CONCURRENCY')).toBe('1');
});

function parallelOf(job: unknown): number {
  return requiredNumber(jsonField(job, 'strategy'), 'max-parallel');
}

function suiteOf(needs: unknown): string {
  const suite = Array.isArray(needs) ? needs[1] : undefined;
  if (typeof suite !== 'string')
    throw new TypeError('expected the released suite as the second need');
  return suite;
}

function expectVisualShard(
  job: unknown,
  early: unknown
): { suite: string; parallel: number } {
  const needs = jsonField(job, 'needs');
  expect(needs).toEqual([NIGHTLY_ADMISSION, expect.any(String)]);
  const condition = requiredString(job, 'if');
  expect(condition).toContain('!cancelled()');
  expect(condition).toContain(
    "needs.verify-nightly-admission.result == 'success'"
  );
  expect(condition).toContain(requiredString(early, 'if').slice(4, -3).trim());
  const parallel = parallelOf(job);
  expect(parallel).toBeGreaterThan(0);
  expect(parallel).toBeLessThanOrEqual(2);
  return { suite: suiteOf(needs), parallel };
}

function releasedByShards(
  jobs: JsonRecord,
  earlyVisual: unknown,
  earlyCoverage: unknown
): Map<string, number> {
  const released = new Map<string, number>();
  for (const id of Object.keys(jobs)) {
    const early = id.startsWith('verify-nightly-visual-')
      ? earlyVisual
      : id.startsWith('verify-nightly-coverage-')
        ? earlyCoverage
        : undefined;
    if (early === undefined) continue;
    const { suite, parallel } = expectVisualShard(
      present(jobs[id], 'jobs[id]'),
      early
    );
    released.set(suite, (released.get(suite) ?? 0) + parallel);
  }
  return released;
}

function releasedFor(
  released: ReadonlyMap<string, number>,
  suite: string
): number {
  return present(released.get(suite), `released.get('${suite}')`);
}

function nightlyMaximum(
  jobs: JsonRecord,
  early: unknown,
  released: ReadonlyMap<string, number>
): number {
  const random = present(
    jobs['verify-nightly-random'],
    "jobs['verify-nightly-random']"
  );
  const gateWith = jsonRecordField(
    jsonField(jobs, 'verify-nightly-gate'),
    'with'
  );
  return (
    requiredNumber(gateWith, 'shards') +
    parallelOf(early) +
    Math.max(1, releasedFor(released, 'verify-nightly-performance')) +
    Math.max(
      parallelOf(random),
      releasedFor(released, 'verify-nightly-random')
    ) +
    Math.max(
      NIGHTLY_SUITES.browser.shards,
      releasedFor(released, 'verify-nightly-browser')
    ) +
    1
  );
}

// regression: nightly-visual-queued-partitions
// regression: nightly-gate-two-runner-deadline
// regression: nightly-gate-serial-task-execution
// regression: nightly-matrices-block-production-startup
test('a full Nightly leaves at least six account runners for Release and pull requests', () => {
  const jobs = present(jsonRecordField(nightlyWorkflow(), 'jobs'), 'jobs');
  const early = present(
    jobs['verify-nightly-visual'],
    "jobs['verify-nightly-visual']"
  );
  const earlyCoverage = present(
    jobs['verify-nightly-coverage'],
    "jobs['verify-nightly-coverage']"
  );
  expect(early).toMatchObject({
    needs: NIGHTLY_ADMISSION,
    strategy: { matrix: { shard: [1, 8, 5] }, 'max-parallel': 2 },
  });
  const released = releasedByShards(jobs, early, earlyCoverage);
  expect([...released.keys()].sort()).toEqual([
    'verify-nightly-browser',
    'verify-nightly-performance',
    'verify-nightly-random',
  ]);
  expect(nightlyMaximum(jobs, early, released)).toBeLessThanOrEqual(14);
  expect(
    jsonRecordField(jsonField(jobs, 'verify-nightly-gate'), 'with')
  ).toMatchObject({ concurrency: 4, shards: 5 });
});

test('Verification enforces read/write after secrets injection', () => {
  const workflow = readFileSync(
    join(root, '.github/workflows/verify-full.yml'),
    'utf8'
  );
  expect(workflow).toContain(
    'secrets-run.ts --fixture -- env TURBO_CACHE=local:rw,remote:rw TURBO_CONCURRENCY='
  );
});

// regression: ci-provider-api-dependency-cache-ref
// regression: windows-dependency-tree-cache-eperm
// regression: mise-action-upgrade-stale-version-contract
test('workspace jobs install frozen dependencies and never archives the linked trees', () => {
  const source = readFileSync(join(root, SETUP_ACTION), 'utf8');
  const steps = setupSteps(source);
  const install = steps.findIndex(
    (step) =>
      jsonField(step, 'run') ===
      'bun install --frozen-lockfile --ignore-scripts'
  );
  expect(install).toBeGreaterThan(-1);
  expect(jsonField(steps[install], 'if')).toBe("inputs.workspace == 'true'");
  expect(source).toMatch(/uses: jdx\/mise-action@[0-9a-f]{40} # v5\./);
  for (const step of steps)
    expect(text(withOf(step), 'key')).not.toMatch(
      /github\.(ref|head_ref|base_ref)|GITHUB_REF/
    );
  expect(
    steps.filter(
      (step) =>
        text(step, 'uses').startsWith('actions/cache') &&
        text(withOf(step), 'path').includes('node_modules')
    )
  ).toEqual([]);
});

// regression: windows-ci-installs-agent-tools
test('setup never installs the laptop-only coding-agent tools or Swift', () => {
  const source = readFileSync(join(root, SETUP_ACTION), 'utf8');
  const mise = readFileSync(join(root, 'mise.toml'), 'utf8');
  const disabled = /MISE_DISABLE_TOOLS=([^"\s]+)/.exec(source)?.[1];
  expect(disabled?.split(',')).toEqual([
    'pipx:graphifyy',
    'pipx:serena-agent',
    'swift',
  ]);
  for (const tool of present(disabled, 'disabled').split(','))
    expect(
      mise.includes(`"${tool}"`) || new RegExp(`^${tool} = `, 'm').test(mise)
    ).toBe(true);
});

function isCacheStep(step: unknown, action: string): boolean {
  return (
    text(step, 'uses').startsWith(action) &&
    text(withOf(step), 'path') === '.cache/setup-generation'
  );
}

test('setup installs with no secret in the environment, restoring generation from a GitHub cache', () => {
  const steps = setupSteps(readFileSync(join(root, SETUP_ACTION), 'utf8'));
  const restore = steps.findIndex((step) =>
    isCacheStep(step, 'actions/cache/restore')
  );
  const install = steps.findIndex(
    (step) =>
      jsonField(step, 'run') ===
      'bun install --frozen-lockfile --ignore-scripts'
  );
  const generate = steps.findIndex(
    (step) => jsonField(step, 'name') === 'Restore generated workspace outputs'
  );
  const save = steps.findIndex((step) =>
    isCacheStep(step, 'actions/cache/save')
  );
  const pinTurbo = steps.findIndex(
    (step) => jsonField(step, 'name') === 'Pin the Turbo Remote Cache team'
  );
  expect(pinTurbo).toBeGreaterThan(-1);
  expect(pinTurbo).toBeGreaterThan(save);
  expect(jsonField(steps[pinTurbo], 'if')).toBe("inputs.workspace == 'true'");
  expect(restore).toBeGreaterThan(-1);
  expect(install).toBeGreaterThan(restore);
  expect(generate).toBeGreaterThan(install);
  expect(save).toBeGreaterThan(generate);
  expect(jsonField(steps[restore], 'if')).toBe("inputs.workspace == 'true'");
  expect(
    jsonField(jsonRecordField(steps[generate], 'env'), 'TURBO_CACHE_DIR')
  ).toBe('.cache/setup-generation');
  expect(
    jsonField(jsonRecordField(steps[generate], 'env'), 'TURBO_TOKEN')
  ).toBe('');
  expect(
    jsonField(jsonRecordField(steps[generate], 'env'), 'PRODUCT_IDENTITY_MODE')
  ).toBe('fixture');
  const pr = Bun.YAML.parse(
    readFileSync(join(root, '.github/workflows/verify-pr.yml'), 'utf8')
  );
  expect(jsonField(jsonRecordField(pr, 'env'), 'TURBO_CACHE_DIR')).toBe(
    jsonField(jsonRecordField(steps[generate], 'env'), 'TURBO_CACHE_DIR')
  );
  expect(text(steps[generate], 'run')).toContain(
    'turbo run --framework-inference=false'
  );
  expect(jsonField(steps[generate], 'if')).toBe("inputs.workspace == 'true'");
  expect(jsonField(steps[save], 'if')).toBe(
    "inputs.workspace == 'true' && (github.ref == 'refs/heads/main' || steps.pr-generation.outputs.changed == 'true') && steps.generation.outputs.cache-hit != 'true'"
  );
});

test('only the first PR shard publishes newly generated archives', () => {
  const steps = setupSteps(readFileSync(join(root, SETUP_ACTION), 'utf8'));
  const writer = steps.find((step) => text(step, 'id') === 'pr-generation');
  expect(text(writer, 'if')).toBe(
    "github.event_name == 'pull_request' && inputs.workspace == 'true' && startsWith(env.VERIFY_PR_SHARD, '1/')"
  );
  expect(text(writer, 'run')).toContain("-name '*.tar.zst' -newer");
  expect(text(writer, 'run')).toContain('changed=true');
});

// regression: verify-pr-saves-bun-download-cache
test('dependencies install straight from the registry without a bun download archive', () => {
  const archives = setupSteps(
    readFileSync(join(root, SETUP_ACTION), 'utf8')
  ).filter((step) => text(withOf(step), 'path') === '~/.bun/install/cache');
  expect(archives).toEqual([]);
});

test('no workflow calls an external secrets action', () => {
  for (const file of [
    'deploy.yml',
    'health.yml',
    'populate.yml',
    'verify-full.yml',
    'verify-nightly.yml',
    'verify-pr.yml',
  ]) {
    const contents = readFileSync(
      join(root, '.github/workflows', file),
      'utf8'
    );
    expect(contents).not.toContain('secrets-action');
  }
});

// regression: turbo-build-unhashed-inputs
test('build hashes its toolchain, shared compiler configs and output-affecting env', () => {
  const tasks = readTurboTasks(root);
  const build = present(tasks['build'], "tasks['build']");
  const offlineShell = present(
    tasks['@apps/product-ts#verify:worker-retirement'],
    "tasks['@apps/product-ts#verify:worker-retirement']"
  );
  expect(readRootTurbo(root).globalDependencies).toContain('mise.toml');
  for (const name of ['VITE_*', 'ANALYZE']) {
    expect(build.env).toContain(name);
  }
  for (const file of [
    'package.json',
    'lingui.config.ts',
    'lingui.solid.config.ts',
  ]) {
    expect(build.inputs).toContain(`$TURBO_ROOT$/${file}`);
  }
  for (const input of ['**/*.po', '**/*.mts', '.env.local']) {
    expect(build.inputs).toContain(input);
  }
  expect(offlineShell.dependsOn).toContain('@apps/product-ts#build');
  expect(offlineShell.inputs).not.toContain('dist/**');
});

const WORKFLOW_FILES = [
  'deploy.yml',
  'health.yml',
  'populate.yml',
  'verify-full.yml',
  'verify-nightly.yml',
  'verify-pr.yml',
];

function hashedEnvNames(): Set<string> {
  const names = new Set<string>();
  const configs = [
    join(root, 'turbo.json'),
    ...['apps', 'libs', 'pkgs'].flatMap((group) =>
      readdirSync(join(root, group)).map((name) =>
        join(root, group, name, 'turbo.json')
      )
    ),
  ];
  for (const path of configs) {
    if (!existsSync(path)) continue;
    const turbo: unknown = JSON.parse(readFileSync(path, 'utf8'));
    const tasks: JsonRecord = jsonRecordField(turbo, 'tasks') ?? {};
    for (const task of Object.values(tasks))
      for (const name of stringsOf(jsonField(task, 'env'))) names.add(name);
  }
  return names;
}

test('no workflow bypasses, redirects or narrows the Turbo remote cache', () => {
  for (const file of WORKFLOW_FILES) {
    const contents = readFileSync(
      join(root, '.github/workflows', file),
      'utf8'
    );
    expect(contents, file).not.toMatch(
      /--force|--no-cache|TURBO_FORCE|TURBO_API|TURBO_TEAM|TURBO_REMOTE_ONLY/
    );
    for (const match of contents.matchAll(/TURBO_CACHE=(\S+)/g))
      expect(match[1], file).toBe('local:rw,remote:rw');
  }
});

test('a workflow sets no hashed env except the pull request range and the profile', () => {
  const hashed = [...hashedEnvNames()];
  const matches = (name: string) =>
    hashed.some((entry) =>
      entry.endsWith('*') ? name.startsWith(entry.slice(0, -1)) : entry === name
    );
  for (const file of WORKFLOW_FILES) {
    const workflow = Bun.YAML.parse(
      readFileSync(join(root, '.github/workflows', file), 'utf8')
    );
    const env: JsonRecord = jsonRecordField(workflow, 'env') ?? {};
    expect(Object.keys(env).filter(matches), file).toEqual(
      file === 'verify-pr.yml' || file === 'verify-full.yml'
        ? ['PR_BASE', 'PR_HEAD', 'VERIFY_PROFILE']
        : file === 'verify-nightly.yml'
          ? ['VERIFY_PROFILE']
          : []
    );
  }
});

test('hosted coverage runs three suites with a single test worker each', () => {
  const step = jobSteps(nightlyWorkflow(), 'verify-nightly-coverage').find(
    (item) => text(item, 'name') === 'verify-nightly:coverage'
  );
  expect(jsonRecordField(step, 'env')).toMatchObject({
    VERIFY_COVERAGE_JOBS: '3',
    VERIFY_TEST_CONCURRENCY: '1',
    TURBO_LOG_ORDER: 'stream',
  });
});

test('PR checks read only the incremental compiler state published from main', () => {
  const workflow = (file: string) =>
    Bun.YAML.parse(readFileSync(join(root, '.github/workflows', file), 'utf8'));
  const warm = workflow('typecheck-cache.yml');
  const job = jsonField(jsonField(warm, 'jobs'), 'typecheck-cache');
  expect(text(job, 'if')).toBe("github.ref == 'refs/heads/main'");
  const steps = jobSteps(warm, 'typecheck-cache');
  const writer = steps.find((step) =>
    text(step, 'uses').startsWith('actions/cache@')
  );
  const paths = [
    'apps/*/.cache/tc.tsbuildinfo',
    'libs/*-harness-ts/.cache/tc.tsbuildinfo',
    'libs/*-client-ts/.cache/tc.tsbuildinfo',
  ];
  expect(text(withOf(writer), 'path').trim().split('\n')).toEqual(paths);
  const prefix = text(withOf(writer), 'restore-keys');
  expect(prefix).toStartWith('tc-v1-');
  expect(text(withOf(writer), 'key')).toBe(prefix + '${{ github.sha }}');
  expect(text(steps.at(-1), 'run')).toContain('turbo run tc ');
  const pr = workflow('verify-pr.yml');
  for (const id of ['verify-shards', 'verify-end']) {
    const caches = jobSteps(pr, id).filter((step) =>
      text(step, 'uses').startsWith('actions/cache')
    );
    expect(caches).toHaveLength(1);
    const reader = caches[0];
    expect(text(reader, 'uses')).toStartWith('actions/cache/restore@');
    expect(text(withOf(reader), 'path')).toBe(text(withOf(writer), 'path'));
    expect(text(withOf(reader), 'restore-keys')).toBe(prefix);
    expect(text(withOf(reader), 'key')).toBe(prefix + '${{ env.PR_BASE }}');
  }
});
