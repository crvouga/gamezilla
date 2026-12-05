#!/usr/bin/env bun
// @io-wall-ok filesystem process environment

import { spawnSync } from 'node:child_process';
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { parseJunit } from '@libs/harness-ts/junit-cases';
import { PRODUCT_HARNESS_TIMEOUT_MS } from '@libs/harness-ts/product-harness-timeout';
import { testFailureSpans } from '@libs/harness-ts/test-failure-spans';
import { wallClock } from '@pkgs/clock-shared-ts/wall';
import { removeTree } from '@pkgs/fs-server-ts/remove-tree';
import { stubFileName, stubSource } from '@pkgs/gherkin-shared-ts/stubs';
import { specParallelism } from '@pkgs/os-server-ts/test-concurrency';
import { slashPath } from '@pkgs/os-shared-ts/slash-path';
import {
  modelStubFileName,
  modelStubSource,
} from '@pkgs/quint-shared-ts/stubs';
import {
  packageSpecUnits,
  readReplayPlans,
  replayPlanFor,
} from './replay-plans';
import type { Part, SpecUnit } from './spec-parts';
import { partOf } from './spec-parts';
import {
  packageSpecDomains,
  packageSpecManifest,
  packageSpecs,
  specWorkers,
} from './spec-sources';
import { isSpecPath, VERIFY_KINDS } from './spec-verify-kinds';

const PACKAGE_DIR = process.cwd();
const STEPS_ENTRY = join(PACKAGE_DIR, 'tests/steps/index.ts');
const QUINT_ENTRY = join(PACKAGE_DIR, 'tests/quint/index.ts');
const REPO_ROOT = resolve(import.meta.dir, '../../..');
const TEST_PACKAGE_NAME = process.env['npm_package_name'] ?? 'unknown';
const TEST_SERVICE_NAME = `${TEST_PACKAGE_NAME}-spec`;

function repoPath(path: string): string {
  return slashPath(relative(REPO_ROOT, path));
}

type Cli = {
  readonly bunArgs: string[];
  readonly part: Part | undefined;
  readonly specPaths: string[];
  readonly testPaths: string[];
  readonly tags: string | undefined;
};

type ValueFlag = '--part' | '--tags';

type CliAccumulator = {
  bunArgs: string[];
  specPaths: string[];
  testPaths: string[];
  tags: string | undefined;
  part: Part | undefined;
  awaiting: ValueFlag | undefined;
};

const TEST_FILE_PATTERN = /\.test\.[cm]?[jt]sx?$/;

function classifyArg(
  arg: string
): ValueFlag | 'inline-tags' | 'spec' | 'test' | 'bun' {
  if (arg === '--part' || arg === '--tags') return arg;
  if (arg.startsWith('--tags=')) return 'inline-tags';
  if (isSpecPath(arg)) return 'spec';
  if (arg.startsWith('tests/') || TEST_FILE_PATTERN.test(arg)) return 'test';
  return 'bun';
}

function takeFlagValue(
  acc: CliAccumulator,
  flag: ValueFlag,
  value: string | undefined
): void {
  if (flag === '--part') acc.part = parsePart(value);
  else acc.tags = value;
}

function takeArg(acc: CliAccumulator, arg: string): void {
  if (acc.awaiting !== undefined) {
    takeFlagValue(acc, acc.awaiting, arg);
    acc.awaiting = undefined;
    return;
  }
  const kind = classifyArg(arg);
  if (kind === '--part' || kind === '--tags') acc.awaiting = kind;
  else if (kind === 'inline-tags') acc.tags = arg.slice('--tags='.length);
  else if (kind === 'spec') acc.specPaths.push(arg);
  else if (kind === 'test') acc.testPaths.push(arg);
  else acc.bunArgs.push(arg);
}

function rejectPartWithPaths(acc: CliAccumulator): void {
  if (acc.part === undefined) return;
  if (acc.specPaths.length === 0 && acc.testPaths.length === 0) return;
  console.error('test-spec: --part splits the whole suite; drop the paths');
  process.exit(1);
}

function parseCli(argv: readonly string[]): Cli {
  const acc: CliAccumulator = {
    bunArgs: [],
    specPaths: [],
    testPaths: [],
    tags: undefined,
    part: undefined,
    awaiting: undefined,
  };
  for (const arg of argv) takeArg(acc, arg);
  if (acc.awaiting !== undefined) takeFlagValue(acc, acc.awaiting, undefined);
  rejectPartWithPaths(acc);
  return {
    bunArgs: acc.bunArgs,
    part: acc.part,
    specPaths: acc.specPaths,
    testPaths: acc.testPaths,
    tags: acc.tags,
  };
}

function parsePart(value: string | undefined): Part {
  const match = /^(\d+)\/(\d+)$/.exec(value ?? '');
  const index = Number(match?.[1]);
  const count = Number(match?.[2]);
  if (match === null || count < 1 || index >= count) {
    console.error(`test-spec: --part wants k/n with 0 <= k < n, got ${value}`);
    process.exit(1);
  }
  return { index, count };
}

function unitsOf(specs: readonly string[], partCount = 1): readonly SpecUnit[] {
  return packageSpecUnits(PACKAGE_DIR, specs, partCount);
}

function selectSpecs(cli: Cli): readonly SpecUnit[] {
  const all = packageSpecs(PACKAGE_DIR, REPO_ROOT);
  if (cli.part !== undefined)
    return partOf(unitsOf(all, cli.part.count), cli.part);
  if (cli.specPaths.length === 0) {
    return cli.testPaths.length === 0 ? unitsOf(all) : [];
  }
  return unitsOf(namedSpecs(cli, all));
}

function namedSpecs(cli: Cli, all: readonly string[]): readonly string[] {
  return cli.specPaths.map((given) => {
    const candidates = [resolve(REPO_ROOT, given), resolve(PACKAGE_DIR, given)];
    const abs = candidates.find((path) => all.includes(path));
    if (abs === undefined) {
      console.error(
        `test-spec: ${given} is not a spec of ${TEST_PACKAGE_NAME}'s specDomains (${packageSpecDomains(PACKAGE_DIR).join(', ')})`
      );
      process.exit(1);
    }
    return abs;
  });
}

function requireEntry(entry: string, what: string): void {
  if (existsSync(entry)) return;
  console.error(
    `test-spec: ${slashPath(relative(PACKAGE_DIR, entry))} is missing — a package whose specDomains hold ${what}`
  );
  process.exit(1);
}

function writeStubs(units: readonly SpecUnit[]): readonly string[] {
  removeTree(SPEC_STUB_DIR);
  if (units.length === 0) return [];
  mkdirSync(SPEC_STUB_DIR, { recursive: true });
  const features = units.filter((unit) => unit.path.endsWith('.feature'));
  const models = units.filter((unit) => unit.path.endsWith('.qnt'));
  if (features.length > 0) {
    requireEntry(
      STEPS_ENTRY,
      'features needs a steps entry that imports its step definitions and calls useHarnessWorld()'
    );
  }
  if (models.length > 0) {
    requireEntry(
      QUINT_ENTRY,
      'Quint models needs a quint entry that imports its model bindings and calls useQuintHarness()'
    );
  }
  return [
    ...writeCheckStubs(units),
    ...writeFeatureStubs(features),
    ...writeModelStubs(models),
  ];
}

function writeFeatureStubs(features: readonly SpecUnit[]): string[] {
  const gherkinBridge = Bun.resolveSync(
    '@pkgs/gherkin-server-ts/bun-test',
    import.meta.dir
  );
  return features.map(({ path: featurePath, slice }) => {
    const featureUri = repoPath(featurePath);
    const file = join(SPEC_STUB_DIR, stubFileName(featureUri, slice));
    writeFileSync(
      file,
      stubSource({
        packageName: TEST_PACKAGE_NAME,
        featurePath,
        featureUri,
        stepsEntry: STEPS_ENTRY,
        bridge: gherkinBridge,
        slice,
        reportDir: REPORT_DIR,
      })
    );
    return `./${slashPath(relative(PACKAGE_DIR, file))}`;
  });
}

function writeModelStubs(models: readonly SpecUnit[]): string[] {
  const plans = readReplayPlans(PACKAGE_DIR);
  const quintBridge = Bun.resolveSync(
    '@pkgs/quint-server-ts/bun-test',
    import.meta.dir
  );
  return models.map(({ path: specPath, slice }) => {
    const specUri = repoPath(specPath);
    const file = join(SPEC_STUB_DIR, modelStubFileName(specUri, slice));
    writeFileSync(
      file,
      modelStubSource({
        packageName: TEST_PACKAGE_NAME,
        specPath,
        specUri,
        quintEntry: QUINT_ENTRY,
        bridge: quintBridge,
        reportDir: REPORT_DIR,
        slice,
        replayPlan: replayPlanFor(plans, specPath),
      })
    );
    return `./${slashPath(relative(PACKAGE_DIR, file))}`;
  });
}

function writeCheckStubs(units: readonly SpecUnit[]): readonly string[] {
  return VERIFY_KINDS.flatMap((kind) => {
    const specs = units.filter((unit) => unit.path.endsWith(kind.suffix));
    if (specs.length === 0) return [];
    const entry = join(PACKAGE_DIR, 'tests', kind.dir, 'index.ts');
    requireEntry(entry, kind.what);
    const bridge = Bun.resolveSync(kind.bridge, import.meta.dir);
    return specs.map(({ path: specPath }) => {
      const specUri = repoPath(specPath);
      const file = join(SPEC_STUB_DIR, kind.fileName(specUri));
      writeFileSync(
        file,
        kind.source({
          packageName: TEST_PACKAGE_NAME,
          specPath,
          specUri,
          entry,
          bridge,
          reportDir: REPORT_DIR,
        })
      );
      return `./${slashPath(relative(PACKAGE_DIR, file))}`;
    });
  });
}

const SOLID_PRELOAD = Bun.resolveSync(
  '@pkgs/bun-test-solid-client-ts/preload',
  import.meta.dir
);
const BASE_PRELOAD = Bun.resolveSync(
  '@libs/harness-ts/preload',
  import.meta.dir
);

const cli = parseCli(process.argv.slice(2));
const BUCKET = cli.part === undefined ? 'all' : `part-${cli.part.index}`;
const REPORT_DIR = join(PACKAGE_DIR, '.cache/harness-report', BUCKET);
const SPEC_STUB_DIR = join(PACKAGE_DIR, '.cache/spec', BUCKET);
const JUNIT_PATH = join(REPORT_DIR, 'junit.xml');
removeTree(REPORT_DIR);
mkdirSync(REPORT_DIR, { recursive: true });

const stubs = writeStubs(selectSpecs(cli));
const withCodeTests =
  cli.specPaths.length === 0 &&
  cli.testPaths.length === 0 &&
  (cli.part?.index ?? 0) === 0 &&
  existsSync(join(PACKAGE_DIR, 'tests/harness'));
const scope = [
  ...stubs,
  ...(withCodeTests ? ['tests/harness'] : []),
  ...cli.testPaths,
];
if (scope.length === 0) {
  console.error(
    `test-spec: nothing to run in ${TEST_PACKAGE_NAME}/${BUCKET}; remove the empty part or fix its spec scope`
  );
  process.exit(1);
}

const result = spawnSync(
  'bun',
  [
    'test',
    '--tsconfig-override',
    join(REPO_ROOT, 'tsconfig.json'),
    '--conditions=browser',
    '--conditions=development',
    '--preload',
    SOLID_PRELOAD,
    '--preload',
    BASE_PRELOAD,
    ...(process.env['HARNESS_PRELOAD'] === undefined
      ? []
      : ['--preload', process.env['HARNESS_PRELOAD']]),
    '--timeout',
    String(PRODUCT_HARNESS_TIMEOUT_MS),
    `--parallel=${String(
      specWorkers(
        process.env,
        packageSpecManifest(PACKAGE_DIR),
        specParallelism(process.env)
      )
    )}`,
    '--no-isolate',
    '--reporter=junit',
    `--reporter-outfile=${JUNIT_PATH}`,
    '--bail=1',
    ...cli.bunArgs,
    ...scope,
  ],
  {
    cwd: PACKAGE_DIR,
    stdio: 'inherit',
    env: {
      ...process.env,
      ...(cli.tags === undefined ? {} : { SPEC_TAGS: cli.tags }),
      HARNESS_REPORT_DIR: REPORT_DIR,
      OBS_TRACE_ARTIFACT_DIR: join(REPORT_DIR, 'traces'),
      OBS_TEST_SERVICE: TEST_SERVICE_NAME,
    },
  }
);

try {
  appendFailureTraces();
} catch (cause) {
  console.error(`test-spec: could not append failure traces: ${String(cause)}`);
}

process.exit(result.status ?? 1);

function appendFailureTraces(): void {
  if (!existsSync(JUNIT_PATH)) return;
  const traceDir = join(REPORT_DIR, 'traces');
  const spans = testFailureSpans(parseJunit(readFileSync(JUNIT_PATH, 'utf8')), {
    buildSha: process.env['GITHUB_SHA'] ?? 'local',
    ...(process.env['GITHUB_RUN_ID'] === undefined
      ? {}
      : { ciRunId: process.env['GITHUB_RUN_ID'] }),
    completedAtMs: wallClock.now(),
    environment: process.env['GITHUB_ACTIONS'] === 'true' ? 'ci' : 'test',
    packageName: TEST_PACKAGE_NAME,
    serviceName: TEST_SERVICE_NAME,
  });
  if (spans.length === 0) return;
  mkdirSync(traceDir, { recursive: true });
  appendFileSync(
    join(traceDir, 'spans.ndjson'),
    `${spans.map((span) => JSON.stringify(span)).join('\n')}\n`,
    'utf8'
  );
}
