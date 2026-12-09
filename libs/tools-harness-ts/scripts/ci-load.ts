// @io-wall-ok filesystem process locale
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import {
  coneTable,
  familyTable,
  fitTable,
  intro,
  leafPackages,
  leafTable,
  summaryTable,
} from './ci-load-tables';
import {
  type RunnerFit,
  type RunnerLoad,
  runnerPoolFit,
} from './ci-runner-capacity';
import { isRecord, type JsonRecord, parseJson } from './json-narrow';
import { createTaskEstimator } from './verify-task-estimates';

function printLine(text: string): void {
  process.stdout.write(`${text}\n`);
}

const TIERS = ['apps', 'libs', 'pkgs'] as const;
const DEP_FIELDS = [
  'dependencies',
  'devDependencies',
  'optionalDependencies',
] as const;
const EXACT_TASKS = new Set([
  'tc',
  'lint',
  'test',
  'test:contract',
  'test:contract:render',
  'verify:models',
  'verify:worker-bundle',
  'verify:rendered-worker',
  'verify:worker-retirement',
  'verify:schema-evolution',
  'verify:actionlint',
  'verify:brand-policy',
  'verify:rebrand',
  'verify:secrets',
  'verify:workflow-security',
  'verify:holdouts',
  'verify:board-contract',
  'verify:root-lint',
  'ci:syncpack',
  'ci:audit',
  'ci:i18n',
  'ci:agent-commands',
  'ci:cache-hygiene',
  'ci:workspace-lifecycle',
  'ci:goals',
  'ci:specs',
  'ci:conformance',
  'ci:spec-ownership',
]);

export type PackageWork = {
  readonly name: string;
  readonly dependencies: readonly string[];
  readonly tasks: readonly string[];
};

export type LoadInput = {
  readonly packages: readonly PackageWork[];
  readonly costs: Readonly<Record<string, number>>;
};

export type PackageLoad = {
  readonly name: string;
  readonly seconds: number;
  readonly poleSeconds: number;
  readonly poleTask: string;
  readonly tasks: number;
};

export type FamilyLoad = {
  readonly family: string;
  readonly tasks: number;
  readonly seconds: number;
};

export type ConeLoad = {
  readonly name: string;
  readonly packages: number;
  readonly seconds: number;
  readonly poleSeconds: number;
  readonly poleTask: string;
};

export type LoadReport = RunnerLoad & {
  readonly packages: number;
  readonly tasks: number;
  readonly measuredTasks: number;
  readonly estimatedTasks: number;
  readonly staleCostKeys: number;
  readonly specTasks: number;
  readonly poleTask: string;
  readonly families: readonly FamilyLoad[];
  readonly leaves: readonly PackageLoad[];
  readonly leafOwnP50: number;
  readonly leafOwnP90: number;
  readonly cones: readonly ConeLoad[];
  readonly fit: RunnerFit;
};

export function isCheckTask(name: string): boolean {
  return (
    EXACT_TASKS.has(name) ||
    /^(test:spec|test:contract|test:unit):\d+$/.test(name) ||
    /^verify:models:\d+(?::\d+)?$/.test(name)
  );
}

export function percentile(values: readonly number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((left, right) => left - right);
  const index = Math.min(
    sorted.length - 1,
    Math.floor((sorted.length - 1) * p)
  );
  return sorted[index] ?? 0;
}

export function loadReport(input: LoadInput): LoadReport {
  const estimate = createTaskEstimator(input.costs);
  const acc: Acc = {
    current: new Set<string>(),
    totals: emptyTotals(),
    families: new Map<string, FamilyLoad>(),
  };
  const own = new Map<string, PackageLoad>();
  for (const pkg of input.packages)
    own.set(pkg.name, packageLoad(pkg, estimate, acc));
  const counts = dependentCounts(input.packages);
  const leaves = [...own.values()]
    .filter((load) => (counts.get(load.name) ?? 0) === 0)
    .filter((load) => load.tasks > 0)
    .sort(bySeconds);
  const dependents = reverseDependencies(input.packages);
  const cones = input.packages
    .map((pkg) => coneLoad(pkg.name, dependents, own))
    .sort(bySeconds)
    .slice(0, 3);
  const leafPoles = leaves.map((load) => load.poleSeconds);
  const report = {
    packages: input.packages.length,
    tasks: acc.totals.tasks,
    measuredTasks: acc.totals.measured,
    estimatedTasks: acc.totals.estimated,
    staleCostKeys: Object.keys(input.costs).filter((id) => !acc.current.has(id))
      .length,
    coldSeconds: acc.totals.cold,
    specTasks: acc.totals.specTasks,
    specSeconds: acc.totals.specSeconds,
    poleSeconds: acc.totals.poleSeconds,
    poleTask: acc.totals.poleTask,
    families: [...acc.families.values()].sort(bySeconds).slice(0, 8),
    leaves,
    leafOwnP50: percentile(
      leaves.map((load) => load.seconds),
      0.5
    ),
    leafOwnP90: percentile(
      leaves.map((load) => load.seconds),
      0.9
    ),
    leafPoleP90: percentile(leafPoles, 0.9),
    leafPoleMax: leaves.reduce(
      (max, load) => Math.max(max, load.poleSeconds),
      0
    ),
    cones,
  };
  return { ...report, fit: runnerPoolFit(report) };
}

type Totals = {
  tasks: number;
  measured: number;
  estimated: number;
  cold: number;
  specTasks: number;
  specSeconds: number;
  poleSeconds: number;
  poleTask: string;
};

function emptyTotals(): Totals {
  return {
    tasks: 0,
    measured: 0,
    estimated: 0,
    cold: 0,
    specTasks: 0,
    specSeconds: 0,
    poleSeconds: 0,
    poleTask: '',
  };
}

type Acc = {
  readonly current: Set<string>;
  readonly totals: Totals;
  readonly families: Map<string, FamilyLoad>;
};

function packageLoad(
  pkg: PackageWork,
  estimate: ReturnType<typeof createTaskEstimator>,
  acc: Acc
): PackageLoad {
  let seconds = 0;
  let poleSeconds = 0;
  let poleTask = pkg.name;
  for (const task of pkg.tasks) {
    const id = `${pkg.name}#${task}`;
    acc.current.add(id);
    const duration = estimate(id);
    seconds += duration.seconds;
    recordTask(acc, id, duration.seconds, duration.durationSource);
    if (duration.seconds > poleSeconds) {
      poleSeconds = duration.seconds;
      poleTask = id;
    }
  }
  return {
    name: pkg.name,
    seconds,
    poleSeconds,
    poleTask,
    tasks: pkg.tasks.length,
  };
}

function recordTask(
  acc: Acc,
  id: string,
  seconds: number,
  source: 'history' | 'family' | 'fallback'
): void {
  const { totals, families } = acc;
  totals.tasks += 1;
  totals.cold += seconds;
  if (source === 'history') totals.measured += 1;
  else totals.estimated += 1;
  if (seconds > totals.poleSeconds) {
    totals.poleSeconds = seconds;
    totals.poleTask = id;
  }
  const family = id.slice(id.indexOf('#') + 1).replace(/:\d+$/, '');
  if (family === 'test:spec') {
    totals.specTasks += 1;
    totals.specSeconds += seconds;
  }
  const row = families.get(family) ?? { family, tasks: 0, seconds: 0 };
  families.set(family, {
    family,
    tasks: row.tasks + 1,
    seconds: row.seconds + seconds,
  });
}

function dependentCounts(
  packages: readonly PackageWork[]
): Map<string, number> {
  const counts = new Map(packages.map((pkg) => [pkg.name, 0]));
  for (const pkg of packages)
    for (const dep of pkg.dependencies) {
      const count = counts.get(dep);
      if (count === undefined) continue;
      counts.set(dep, count + 1);
    }
  return counts;
}

function reverseDependencies(
  packages: readonly PackageWork[]
): Map<string, string[]> {
  const dependents = new Map<string, string[]>();
  for (const pkg of packages) dependents.set(pkg.name, []);
  for (const pkg of packages)
    for (const dep of pkg.dependencies) dependents.get(dep)?.push(pkg.name);
  return dependents;
}

function reachableDependents(
  name: string,
  dependents: ReadonlyMap<string, readonly string[]>
): Set<string> {
  const seen = new Set<string>([name]);
  const stack = [name];
  const maxPops = dependents.size + 1;
  for (let pops = 0; pops < maxPops && stack.length > 0; pops += 1) {
    const current = stack.pop() ?? name;
    for (const next of dependents.get(current) ?? []) {
      if (seen.has(next)) continue;
      seen.add(next);
      stack.push(next);
    }
  }
  if (stack.length > 0)
    throw new RangeError(
      `dependency cone of ${name} exceeds the package graph`
    );
  return seen;
}

function coneLoad(
  name: string,
  dependents: ReadonlyMap<string, readonly string[]>,
  own: ReadonlyMap<string, PackageLoad>
): ConeLoad {
  const seen = reachableDependents(name, dependents);
  let seconds = 0;
  let poleSeconds = 0;
  let poleTask = name;
  for (const member of seen) {
    const load = own.get(member);
    if (!load) continue;
    seconds += load.seconds;
    if (load.poleSeconds > poleSeconds) {
      poleSeconds = load.poleSeconds;
      poleTask = load.poleTask;
    }
  }
  return { name, packages: seen.size, seconds, poleSeconds, poleTask };
}

function bySeconds<
  T extends { readonly seconds: number; readonly name?: string },
>(left: T, right: T): number {
  return (
    right.seconds - left.seconds ||
    (left.name ?? '').localeCompare(right.name ?? '')
  );
}

export function renderMeasuredLoad(report: LoadReport): string {
  return [
    intro(report),
    '',
    summaryTable(report),
    '',
    '### Families',
    '',
    familyTable(report.families),
    '',
    '### Leaves',
    '',
    leafTable(report),
    '',
    leafPackages(report.leaves.slice(0, 5)),
    '',
    '### Widest dependency cones',
    '',
    coneTable(report.cones),
    '',
    '### Runner',
    '',
    fitTable(report.fit),
  ].join('\n');
}

function costEntry(
  path: string,
  id: string,
  seconds: unknown
): [string, number] {
  if (typeof seconds !== 'number') {
    throw new TypeError(`${path}: ${id} must be a duration in seconds`);
  }
  return [id, seconds];
}

function readCosts(path: string): Record<string, number> {
  const parsed = parseJson(readFileSync(path, 'utf8'), isRecord, path);
  return Object.fromEntries(
    Object.entries(parsed).map(([id, seconds]) => costEntry(path, id, seconds))
  );
}

export function readLoadInput(root: string): LoadInput {
  const packages = TIERS.flatMap((tier) => readTier(join(root, tier)));
  const costs = readCosts(
    join(root, 'libs/tools-harness-ts/scripts/verify-task-costs.json')
  );
  return { packages, costs };
}

function readTier(dir: string): PackageWork[] {
  return readdirSync(dir).flatMap((name) => {
    const work = readPackage(join(dir, name, 'package.json'));
    return work ? [work] : [];
  });
}

function readManifestRecord(path: string): JsonRecord | undefined {
  try {
    return parseJson(readFileSync(path, 'utf8'), isRecord, path);
  } catch {
    return undefined;
  }
}

function readPackage(path: string): PackageWork | null {
  const pkg = readManifestRecord(path);
  if (pkg === undefined) return null;
  const name = pkg['name'];
  if (typeof name !== 'string') return null;
  const scripts = pkg['scripts'];
  const names =
    typeof scripts === 'object' && scripts !== null
      ? Object.keys(scripts).filter(isCheckTask)
      : [];
  return { name, dependencies: workspaceDeps(pkg), tasks: names };
}

function workspaceDeps(pkg: JsonRecord): string[] {
  const deps: string[] = [];
  for (const field of DEP_FIELDS) {
    const table = pkg[field];
    if (typeof table !== 'object' || table === null) continue;
    for (const [name, spec] of Object.entries(table))
      if (typeof spec === 'string' && spec.startsWith('workspace:'))
        deps.push(name);
  }
  return deps;
}

export const MEASURED_LOAD_PATH = '.cache/ci-load/MEASURED_LOAD.md';

if (import.meta.main) {
  const root = join(import.meta.dirname, '../../..');
  const section = renderMeasuredLoad(loadReport(readLoadInput(root)));
  if (process.argv[2] === '--write') {
    const path = join(root, MEASURED_LOAD_PATH);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, `# Measured load\n\n${section.trim()}\n`);
    printLine(`ci-load: wrote ${path}`);
  } else {
    printLine(section);
  }
}
