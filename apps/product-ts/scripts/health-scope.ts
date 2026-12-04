// @io-wall-ok filesystem
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { isSyntheticFeatureSource } from '@pkgs/gherkin-shared-ts/tags';
import { isLiveObjectiveSource } from '@pkgs/openslo-shared-ts/live';
import {
  FEATURE_SUFFIX,
  PACKAGE_DIR,
  REPO_ROOT,
  SLO_SUFFIX,
} from './health-paths';

export type Cli = {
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

export function liveDomains(): readonly string[] {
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
