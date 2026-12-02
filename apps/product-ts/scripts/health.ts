#!/usr/bin/env bun
// @io-wall-ok filesystem process environment

import { spawn } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { isProductionEnv } from '@libs/infra-shared-ts/env-file';
import { envFile } from '@libs/infra-shared-ts/envs';
import { exportSecretsMapLive } from '@libs/secrets-server-ts/secrets-io';
import { wallClock, wallTimers } from '@pkgs/clock-shared-ts/wall';
import { readEvidence } from '@pkgs/conformance-server-ts/evidence-store';
import { removeTree } from '@pkgs/fs-server-ts/remove-tree';
import { stubFileName, stubSource } from '@pkgs/gherkin-shared-ts/stubs';
import { isSyntheticFeatureSource } from '@pkgs/gherkin-shared-ts/tags';
import { createDeadlineFetch } from '@pkgs/http-client-shared-ts/deadline-fetch';
import { createGlobalHttpClient } from '@pkgs/http-client-shared-ts/global';
import { createPrometheusClient } from '@pkgs/observability-root-shared-ts/prometheus';
import { readFailures } from '@pkgs/openslo-server-ts/failures';
import { isLiveObjectiveSource } from '@pkgs/openslo-shared-ts/live';
import { sloStubFileName, sloStubSource } from '@pkgs/openslo-shared-ts/stubs';
import { slashPath } from '@pkgs/os-shared-ts/slash-path';
import type { ConfirmOutcome } from './health-check-results';
import {
  confirmCheckResults,
  featureVerdicts,
  recordCheckResults,
} from './health-check-results';

const PACKAGE_DIR = resolve(import.meta.dir, '..');
const REPO_ROOT = resolve(PACKAGE_DIR, '../..');
const STEPS_ENTRY = join(PACKAGE_DIR, 'tests/steps/live-index.ts');
const SLO_ENTRY = join(PACKAGE_DIR, 'tests/openslo/index.ts');
const FEATURE_SUFFIX = '.feature';
const SLO_SUFFIX = '.openslo.yaml';
const SCENARIO_TIMEOUT_MS = 15 * 60 * 1000;

type RunDirs = { readonly stubDir: string; readonly reportDir: string };

const FEATURE_DIRS: RunDirs = {
  stubDir: join(PACKAGE_DIR, '.cache/spec-live'),
  reportDir: join(PACKAGE_DIR, '.cache/health-report'),
};
const OBJECTIVE_DIRS: RunDirs = {
  stubDir: join(PACKAGE_DIR, '.cache/spec-live-objectives'),
  reportDir: join(PACKAGE_DIR, '.cache/health-objectives-report'),
};

type Cli = {
  readonly specPaths: readonly string[];
  readonly tags: string | undefined;
  readonly objectives: boolean;
  readonly synthetic: boolean;
  readonly release: boolean;
  readonly target: string | undefined;
  readonly bunArgs: readonly string[];
};

type BooleanFlag = 'objectives' | 'synthetic' | 'release';
type ValueFlag = 'tags' | 'target';

const BOOLEAN_FLAGS: ReadonlyMap<string, BooleanFlag> = new Map<
  string,
  BooleanFlag
>([
  ['--objectives', 'objectives'],
  ['--synthetic', 'synthetic'],
  ['--release', 'release'],
]);

const VALUE_FLAGS: ReadonlyMap<string, ValueFlag> = new Map<string, ValueFlag>([
  ['--tags', 'tags'],
  ['--target', 'target'],
]);

type CliState = {
  specPaths: string[];
  bunArgs: string[];
  tags: string | undefined;
  objectives: boolean;
  synthetic: boolean;
  release: boolean;
  target: string | undefined;
};

function inlineValueFlag(
  arg: string
): { readonly flag: ValueFlag; readonly value: string } | null {
  for (const [name, flag] of VALUE_FLAGS) {
    const prefix = `${name}=`;
    if (arg.startsWith(prefix))
      return { flag, value: arg.slice(prefix.length) };
  }
  return null;
}

function isSpecPath(arg: string): boolean {
  return arg.endsWith(FEATURE_SUFFIX) || arg.endsWith(SLO_SUFFIX);
}

function applyCliArg(state: CliState, arg: string): ValueFlag | null {
  const booleanFlag = BOOLEAN_FLAGS.get(arg);
  if (booleanFlag !== undefined) {
    state[booleanFlag] = true;
    return null;
  }
  const valueFlag = VALUE_FLAGS.get(arg);
  if (valueFlag !== undefined) return valueFlag;
  const inline = inlineValueFlag(arg);
  if (inline !== null) {
    state[inline.flag] = inline.value;
  } else if (isSpecPath(arg)) {
    state.specPaths.push(arg);
  } else {
    state.bunArgs.push(arg);
  }
  return null;
}

export function parseCli(argv: readonly string[]): Cli {
  const state: CliState = {
    specPaths: [],
    bunArgs: [],
    tags: undefined,
    objectives: false,
    synthetic: false,
    release: false,
    target: undefined,
  };
  let awaitingValue: ValueFlag | null = null;
  for (const arg of argv) {
    if (awaitingValue === null) {
      awaitingValue = applyCliArg(state, arg);
    } else {
      state[awaitingValue] = arg;
      awaitingValue = null;
    }
  }
  return state;
}

export function targetEnv(target: string): string | null {
  if (target === 'dev' || target === 'test') return 'dev';
  if (target === 'prd' || target === 'production') return 'prd';
  return null;
}

function liveDomains(): readonly string[] {
  const manifest: unknown = JSON.parse(
    readFileSync(join(PACKAGE_DIR, 'package.json'), 'utf8')
  );
  if (typeof manifest !== 'object' || manifest === null) return [];
  const domains: unknown = Reflect.get(manifest, 'liveDomains');
  if (!Array.isArray(domains)) return [];
  return domains.filter(
    (domain): domain is string => typeof domain === 'string'
  );
}

function specsWhere(
  suffix: string,
  take: (text: string) => boolean
): readonly string[] {
  const root = join(REPO_ROOT, 'specs');
  return readdirSync(root, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .flatMap((domain) => {
      const dir = join(root, domain.name);
      return readdirSync(dir, { withFileTypes: true })
        .filter((entry) => entry.isFile() && entry.name.endsWith(suffix))
        .map((entry) => join(dir, entry.name))
        .filter((path) => take(readFileSync(path, 'utf8')));
    })
    .sort();
}

export function allSpecs(): readonly string[] {
  const fromDomains = liveDomains().flatMap((domain) => {
    const dir = join(REPO_ROOT, 'specs', domain);
    if (!existsSync(dir)) return [];
    return [`*${FEATURE_SUFFIX}`, `*${SLO_SUFFIX}`]
      .flatMap((glob) => [...new Bun.Glob(glob).scanSync({ cwd: dir })])
      .map((file) => join(dir, file));
  });
  return [
    ...new Set([
      ...fromDomains,
      ...specsWhere(FEATURE_SUFFIX, isSyntheticFeatureSource),
      ...specsWhere(SLO_SUFFIX, isLiveObjectiveSource),
    ]),
  ].sort();
}

export const RELEASE_JOURNEYS: readonly string[] = [
  'specs/journeys/first-opening.feature',
  'specs/journeys/reopening.feature',
  'specs/journeys/critical-journeys.feature',
];

const RELEASE_PROBES = [
  'specs/auth/sign-in.feature',
  'specs/billing/payments.feature',
  'specs/runtime/connected-services.feature',
  'specs/runtime/reaching-the-app.feature',
  'specs/runtime/serving-people.feature',
  'specs/runtime/stored-files.feature',
  'specs/spaces/live-updates.feature',
  'specs/spaces/spaces.feature',
];

export function scopedSpecs(cli: Cli): readonly string[] {
  if (cli.release)
    return [...RELEASE_PROBES, ...RELEASE_JOURNEYS].map((path) =>
      join(REPO_ROOT, path)
    );
  const all = allSpecs();
  if (!cli.synthetic) return all;
  return all.filter(
    (path) =>
      path.endsWith(FEATURE_SUFFIX) &&
      isSyntheticFeatureSource(readFileSync(path, 'utf8'))
  );
}

export type Selection =
  | { readonly ok: true; readonly specs: readonly string[] }
  | { readonly ok: false; readonly error: string };

export function selectSpecs(input: {
  readonly all: readonly string[];
  readonly cli: Cli;
}): Selection {
  const { all, cli } = input;
  const suffix = cli.objectives ? SLO_SUFFIX : FEATURE_SUFFIX;
  if (cli.objectives && cli.tags !== undefined) {
    return {
      ok: false,
      error: '--objectives takes no --tags (objectives carry no tags)',
    };
  }
  if (cli.specPaths.length === 0) {
    return { ok: true, specs: all.filter((path) => path.endsWith(suffix)) };
  }
  const specs: string[] = [];
  for (const given of cli.specPaths) {
    const abs = resolve(REPO_ROOT, given);
    if (!all.includes(abs)) {
      return { ok: false, error: `${given} is not a spec of liveDomains` };
    }
    if (!abs.endsWith(suffix)) {
      const error = cli.objectives
        ? `${given} is not an objective file`
        : `${given} is an objective file: run it with --objectives`;
      return { ok: false, error };
    }
    specs.push(abs);
  }
  return { ok: true, specs };
}

export type Environment = {
  readonly production: boolean;
  readonly observability: boolean;
  readonly deployment: boolean;
};

const ENVIRONMENT_NEEDS = [
  'production',
  'observability',
  'deployment',
] as const satisfies readonly (keyof Environment)[];

export type HostLimit = {
  readonly feature: string;
  readonly scenario?: string;
  readonly needs: keyof Environment;
  readonly why: string;
};

export const HOST_LIMITS: readonly HostLimit[] = [
  {
    feature: 'specs/journeys/critical-journeys.feature',
    needs: 'production',
    why: 'the critical journeys drive a real browser against the production web app',
  },
  {
    feature: 'specs/billing/payments.feature',
    scenario: 'People can pay for Plus in production',
    needs: 'production',
    why: 'only production takes real payments',
  },
  {
    feature: 'specs/runtime/request-records.feature',
    needs: 'observability',
    why: 'with OBSERVABILITY_ENABLED=0 the environment keeps no request records',
  },
  {
    feature: 'specs/runtime/serving-people.feature',
    scenario:
      'The app brings up what people saved without keeping them waiting',
    needs: 'observability',
    why: 'with OBSERVABILITY_ENABLED=0 the environment keeps no request records to measure',
  },
  {
    feature: 'specs/profile/finding-a-person.feature',
    needs: 'observability',
    why: 'with OBSERVABILITY_ENABLED=0 the environment keeps no trail of what happened to a person',
  },
  {
    feature: 'specs/auth/sign-in.feature',
    scenario: 'Google agrees to send people back after they sign in',
    needs: 'production',
    why: "only production's callback host (env-file hosts.auth) is registered with Google",
  },
  {
    feature: 'specs/auth/sign-in.feature',
    needs: 'deployment',
    why: "it reads the deployed environment's sign-in settings from its secret store",
  },
  {
    feature: 'specs/billing/payments.feature',
    needs: 'deployment',
    why: "it reads the deployed environment's billing mode from its secret store",
  },
  {
    feature: 'specs/runtime/declared-environment.feature',
    needs: 'deployment',
    why: "it compares the deployed environment's infrastructure with what the team declared",
  },
  {
    feature: 'specs/runtime/serving-people.feature',
    needs: 'deployment',
    why: "it checks the deployed environment's database and settings through its secret store",
  },
  {
    feature: 'specs/runtime/stored-files.feature',
    needs: 'deployment',
    why: "it reads the deployed environment's bucket from its secret store",
  },
  {
    feature: 'specs/runtime/reaching-the-app.feature',
    needs: 'deployment',
    why: "it checks the deployed environment's addresses and certificates",
  },
  {
    feature: 'specs/runtime/connected-services.feature',
    needs: 'deployment',
    why: "it checks the deployed environment's credentials with each outside service",
  },
  {
    feature: 'specs/runtime/data-copies.feature',
    needs: 'deployment',
    why: "it asks PlanetScale for the deployed environment's database backups",
  },
  {
    feature: 'specs/spaces/spaces.feature',
    needs: 'deployment',
    why: "it reads the deployed environment's Cloudflare account",
  },
  {
    feature: 'specs/spaces/live-updates.feature',
    needs: 'deployment',
    why: "it reads the deployed environment's synced configuration from its database",
  },
];

export const BROWSER_FREE_FEATURES: readonly string[] = [
  'specs/auth/sign-in.feature',
  'specs/billing/payments.feature',
  'specs/feedback/receiving-bug-reports.feature',
  'specs/profile/finding-a-person.feature',
  'specs/runtime/connected-services.feature',
  'specs/runtime/data-copies.feature',
  'specs/runtime/declared-environment.feature',
  'specs/runtime/reaching-the-app.feature',
  'specs/runtime/request-records.feature',
  'specs/runtime/serving-people.feature',
  'specs/runtime/stored-files.feature',
  'specs/spaces/live-updates.feature',
  'specs/spaces/spaces.feature',
];

export type HealthLanes = {
  readonly browser: readonly string[];
  readonly browserFree: readonly string[];
};

export function healthLanes(features: readonly string[]): HealthLanes {
  const free = (path: string) =>
    BROWSER_FREE_FEATURES.includes(slashPath(relative(REPO_ROOT, path)));
  return {
    browser: features.filter((path) => !free(path)),
    browserFree: features.filter(free),
  };
}

export function hostSkips(
  env: Environment,
  featureUri: string
): { readonly wholeFeature: boolean; readonly scenarios: readonly string[] } {
  const limits = HOST_LIMITS.filter(
    (limit) => limit.feature === featureUri && !env[limit.needs]
  );
  return {
    wholeFeature: limits.some((limit) => limit.scenario === undefined),
    scenarios: limits.flatMap((limit) =>
      limit.scenario === undefined ? [] : [limit.scenario]
    ),
  };
}

function freshDirs(dirs: RunDirs): void {
  for (const dir of [dirs.stubDir, dirs.reportDir]) {
    removeTree(dir);
    mkdirSync(dir, { recursive: true });
  }
}

export function writeFeatureStubs(
  env: Environment,
  features: readonly string[],
  dirs: RunDirs,
  stepsEntry = STEPS_ENTRY
): readonly string[] {
  const { stubDir, reportDir } = dirs;
  const bridge = Bun.resolveSync(
    '@pkgs/gherkin-server-ts/bun-test',
    import.meta.dir
  );
  return features.flatMap((featurePath) => {
    const featureUri = slashPath(relative(REPO_ROOT, featurePath));
    const skips = hostSkips(env, featureUri);
    if (skips.wholeFeature) return [];
    const file = join(stubDir, stubFileName(featureUri));
    writeFileSync(
      file,
      stubSource({
        packageName: '@apps/product-ts',
        featurePath,
        featureUri,
        stepsEntry,
        bridge,
        skip: skips.scenarios,
        reportDir,
        layer: 'release',
      })
    );
    return [`./${slashPath(relative(PACKAGE_DIR, file))}`];
  });
}

export function writeSloStubs(
  objectives: readonly string[],
  dirs: RunDirs,
  environment?: string
): readonly string[] {
  if (objectives.length === 0) return [];
  if (!existsSync(SLO_ENTRY)) {
    console.error(
      `health: ${slashPath(relative(PACKAGE_DIR, SLO_ENTRY))} is missing — liveDomains hold OpenSLO objectives, so an entry must import one tests/openslo/<stem>.binding.ts per objective file (each with spec: '<stem>')`
    );
    process.exit(1);
  }
  const { stubDir, reportDir } = dirs;
  const bridge = Bun.resolveSync(
    '@pkgs/openslo-server-ts/bun-test',
    import.meta.dir
  );
  return objectives.map((specPath) => {
    const specUri = slashPath(relative(REPO_ROOT, specPath));
    const file = join(stubDir, sloStubFileName(specUri));
    writeFileSync(
      file,
      sloStubSource({
        packageName: '@apps/product-ts',
        specPath,
        specUri,
        entry: SLO_ENTRY,
        bridge,
        reportDir,
        ...(environment === undefined ? {} : { environment }),
      })
    );
    return `./${slashPath(relative(PACKAGE_DIR, file))}`;
  });
}

export const ALERT_FAILURES_DIR = join(REPO_ROOT, '.cache/health-alerts');

export function alertFailuresFile(environment: string): string {
  return join(ALERT_FAILURES_DIR, `failures-${environment}.json`);
}

function keepObjectiveFailures(environment: string): void {
  const failures = readFailures(OBJECTIVE_DIRS.reportDir);
  mkdirSync(ALERT_FAILURES_DIR, { recursive: true });
  writeFileSync(
    alertFailuresFile(environment),
    `${JSON.stringify(failures, null, 2)}\n`
  );
  if (failures.length > 0) {
    console.log(
      `health objectives: ${String(failures.length)} failed checks in ${environment} kept in ${slashPath(relative(REPO_ROOT, alertFailuresFile(environment)))}`
    );
  }
}

function environmentOffers(): {
  readonly name: string;
  readonly offers: Environment;
} {
  const env = envFile(process.env['SECRETS_ENV']?.trim() || 'dev');
  return {
    name: env.env,
    offers: {
      production: isProductionEnv(env),
      observability:
        (process.env['OBSERVABILITY_ENABLED'] ?? '').trim() !== '0',
      deployment: true,
    },
  };
}

function writeStubs(
  cli: Cli,
  environment: { readonly name: string; readonly offers: Environment }
): { readonly lanes: HealthLanes; readonly features: readonly string[] } {
  const { offers } = environment;
  const selection = selectSpecs({ all: scopedSpecs(cli), cli });
  if (!selection.ok) {
    console.error(`health: ${selection.error} (${liveDomains().join(', ')})`);
    process.exit(1);
  }
  freshDirs(cli.objectives ? OBJECTIVE_DIRS : FEATURE_DIRS);
  if (cli.objectives) {
    return {
      lanes: {
        browser: writeSloStubs(
          selection.specs,
          OBJECTIVE_DIRS,
          environment.name
        ),
        browserFree: [],
      },
      features: [],
    };
  }
  const lanes = healthLanes(selection.specs);
  return {
    lanes: {
      browser: writeFeatureStubs(offers, lanes.browser, FEATURE_DIRS),
      browserFree: writeFeatureStubs(offers, lanes.browserFree, FEATURE_DIRS),
    },
    features: selection.specs
      .map((path) => slashPath(relative(REPO_ROOT, path)))
      .filter((uri) => !hostSkips(offers, uri).wholeFeature),
  };
}

async function recordChecks(input: {
  readonly cli: Cli;
  readonly environment: string;
  readonly features: readonly string[];
  readonly secrets: ReadonlyMap<string, string>;
}): Promise<boolean> {
  if (input.cli.objectives || input.cli.tags !== undefined) return true;
  const version = process.env['GITHUB_SHA']?.trim() || 'local';
  const outcome = await recordCheckResults({
    verdicts: featureVerdicts({
      featureUris: input.features,
      records: readEvidence(FEATURE_DIRS.reportDir).records,
    }),
    environment: input.environment,
    version,
    secrets: input.secrets,
    fetch: createDeadlineFetch({
      fetch: createGlobalHttpClient().fetch,
      timers: wallTimers,
      timeoutMs: 15_000,
    }),
    nowMs: wallClock.now(),
  });
  if (!outcome.recorded) {
    console.error(`health: check results not recorded: ${outcome.reason}`);
    return false;
  }
  console.log(
    `health: recorded ${String(outcome.checks)} check results for the objectives`
  );
  if (input.cli.release) return true;
  const confirmed = await confirmRecorded({
    names: outcome.names,
    environment: input.environment,
    version,
    secrets: input.secrets,
  });
  if (!confirmed.confirmed) {
    console.error(`health: check results not stored: ${confirmed.reason}`);
    return false;
  }
  console.log('health: every recorded check result is queryable');
  return true;
}

async function confirmRecorded(input: {
  readonly names: readonly string[];
  readonly environment: string;
  readonly version: string;
  readonly secrets: ReadonlyMap<string, string>;
}): Promise<ConfirmOutcome> {
  const read = (key: string) => input.secrets.get(key)?.trim() ?? '';
  const [url, user, token] = [
    read('OBS_PROMETHEUS_URL'),
    read('OBS_PROMETHEUS_USER'),
    read('OBS_TEMPO_TOKEN'),
  ];
  if (url === '' || user === '' || token === '')
    return {
      confirmed: false,
      reason:
        "OBS_PROMETHEUS_URL, OBS_PROMETHEUS_USER and OBS_TEMPO_TOKEN must be set in the environment's secrets to read the results back",
    };
  return confirmCheckResults({
    checks: input.names,
    environment: input.environment,
    version: input.version,
    prometheus: createPrometheusClient({
      baseUrl: url,
      user,
      token,
      fetch: createDeadlineFetch({
        fetch: createGlobalHttpClient().fetch,
        timers: wallTimers,
        timeoutMs: 15_000,
      }),
    }),
    now: () => wallClock.now(),
    wait: (ms) =>
      new Promise<void>((resolve) => {
        wallTimers.setTimeout(resolve, ms);
      }),
  });
}

function applyTarget(target: string | undefined): void {
  if (target === undefined) return;
  const env = targetEnv(target);
  if (env === null) {
    console.error(
      `health: --target ${target} is not an environment (dev, test, prd, production)`
    );
    process.exit(1);
  }
  process.env['SECRETS_ENV'] = env;
}

export function healthTestArguments(
  cli: Cli,
  stubs: readonly string[]
): readonly string[] {
  return [
    'test',
    '--timeout',
    String(SCENARIO_TIMEOUT_MS),
    '--max-concurrency',
    '1',
    ...cli.bunArgs,
    ...stubs,
  ];
}

export function healthTestEnvironment(input: {
  readonly environment: string;
  readonly tags: string;
  readonly vars: NodeJS.ProcessEnv;
  readonly secrets: ReadonlyMap<string, string>;
  readonly browser?: boolean;
}): NodeJS.ProcessEnv {
  return {
    ...input.vars,
    ...Object.fromEntries(input.secrets),
    SPEC_TAGS: input.tags,
    SPEC_WORLD: 'live',
    SECRETS_ENV: input.environment,
    ...(input.browser === false ? { LIVE_BROWSER: '0' } : {}),
  };
}

export function lanesStatus(statuses: readonly (number | null)[]): number {
  for (const status of statuses) if (status !== 0) return status ?? 1;
  return 0;
}

export type LaneRun = {
  readonly stubs: readonly string[];
  readonly browser: boolean;
};

export function laneRuns(lanes: HealthLanes): readonly LaneRun[] {
  return [
    ...(lanes.browser.length === 0
      ? []
      : [{ stubs: lanes.browser, browser: true }]),
    ...lanes.browserFree.map((stub) => ({ stubs: [stub], browser: false })),
  ];
}

async function runLanes(
  cli: Cli,
  lanes: HealthLanes,
  environment: Omit<Parameters<typeof healthTestEnvironment>[0], 'browser'>
): Promise<readonly (number | null)[]> {
  const run = ({ stubs, browser }: LaneRun) =>
    new Promise<number | null>((done) => {
      const output: Buffer[] = [];
      const child = spawn('bun', healthTestArguments(cli, stubs), {
        cwd: PACKAGE_DIR,
        stdio: browser ? 'inherit' : ['ignore', 'pipe', 'pipe'],
        env: healthTestEnvironment({ ...environment, browser }),
      });
      child.stdout?.on('data', (chunk: Buffer) => output.push(chunk));
      child.stderr?.on('data', (chunk: Buffer) => output.push(chunk));
      if (!browser) console.log(`health: ${stubs.join(' ')} started`);
      child
        .on('error', () => done(1))
        .on('close', (code) => {
          process.stdout.write(Buffer.concat(output));
          done(code);
        });
    });
  return Promise.all(laneRuns(lanes).map(run));
}

if (import.meta.main) {
  const feature = process.env['HEALTH_SPEC']?.trim();
  const cli = parseCli([
    ...process.argv.slice(2),
    ...(feature ? [feature] : []),
  ]);
  if ((cli.synthetic || cli.release) && cli.objectives) {
    console.error('health: --synthetic and --release do not run objectives');
    process.exit(1);
  }
  applyTarget(cli.target);
  const { name, offers } = environmentOffers();
  const tags = cli.tags ?? '';
  const missing = ENVIRONMENT_NEEDS.filter((need) => !offers[need]);
  const label = cli.release
    ? 'release health'
    : cli.synthetic
      ? 'synthetic'
      : 'health';
  console.log(
    `${label}${cli.objectives ? ' objectives' : ''}: ${name}${missing.length > 0 ? ` — without ${missing.join(', ')}` : ''}${tags.length > 0 ? ` — ${tags}` : ''}`
  );
  const { lanes, features } = writeStubs(cli, { name, offers });
  if (lanes.browser.length + lanes.browserFree.length === 0) {
    console.error('health: nothing to run');
    process.exit(1);
  }
  const secrets = await exportSecretsMapLive(name);
  const statuses = await runLanes(cli, lanes, {
    environment: name,
    tags,
    vars: process.env,
    secrets,
  });
  const evidenceLanded = await recordChecks({
    cli,
    environment: name,
    features,
    secrets,
  });
  if (cli.objectives) keepObjectiveFailures(name);
  process.exit(lanesStatus(statuses) || (evidenceLanded ? 0 : 1));
}
