// @io-wall-ok filesystem locale
import { type Dirent, existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, posix, relative, resolve } from 'node:path';
import { specInputProblems } from '@libs/harness-ts/spec-inputs';
import type { PackageSpecs } from '@pkgs/gherkin-shared-ts/check';
import type { ExtractedStep } from '@pkgs/gherkin-shared-ts/extract';
import {
  extractStepImports,
  extractSteps,
} from '@pkgs/gherkin-shared-ts/extract';
import type { SpecFeature } from '@pkgs/gherkin-shared-ts/parse';
import { parseFeature } from '@pkgs/gherkin-shared-ts/parse';
import { slashPath } from '@pkgs/os-shared-ts/slash-path';
import { formatPhaseArg, parsePhaseArg } from './model-phase';
import { campaignOwnershipProblems, specCampaigns } from './spec-campaigns';
import type { BindingKind } from './spec-kinds';
import {
  BINDING_KINDS,
  bindingProblems,
  contextEntryProblem,
  specsRootEntryProblem,
} from './spec-kinds';
import {
  featuresFor,
  liveObjectivePaths,
  objectivesFor,
  syntheticFeatures,
} from './spec-live';
import { stepRegistrationGlobs } from './step-registration-globs';
import { resolvePackageTask } from './turbo-config';

export const REPO_ROOT = resolve(import.meta.dir, '../../..');
export const SHARED_STEPS_DIR = 'libs/harness-ts/src';
export const SPECS_DIR = 'specs';
const SHARED_STEPS_IMPORT = '@libs/harness-ts/platform';
const TIERS = ['apps', 'libs', 'pkgs'] as const;
const SPEC_RUNNER = 'bun run ../../libs/harness-ts/scripts/test-spec.ts';
export const MODELS_RUNNER =
  'bun run ../../libs/tools-harness-ts/scripts/verify-models.ts';
export const MAX_SPEC_PARTS = 192;
export const MAX_MODEL_PARTS = 22;
const MAX_LISTED_ENTRIES = 1 << 22;

export type SpecPackage = PackageSpecs & {
  readonly dir: string;
  readonly specDomains: readonly string[];
  readonly liveDomains: readonly string[];
  readonly stepsEntry: string | null;
  readonly models: readonly string[];
  readonly decisions: readonly string[];
  readonly structures: readonly string[];
  readonly objectives: readonly string[];
  readonly problems: readonly string[];
};

type Manifest = {
  readonly name?: string | undefined;
  readonly specDomains?: readonly string[] | undefined;
  readonly liveDomains?: readonly string[] | undefined;
  readonly specParts?: number | undefined;
  readonly modelParts?: number | undefined;
  readonly proofParts?: number | undefined;
  readonly proofGroups?: readonly string[] | undefined;
  readonly phaseParts?: Readonly<Record<string, number>> | undefined;
  readonly scripts?: Readonly<Record<string, string>> | undefined;
};

type PackageContext = {
  readonly byName: ReadonlyMap<string, string>;
  readonly synthetic: ReturnType<typeof syntheticFeatures>;
  readonly liveObjectives: ReturnType<typeof liveObjectivePaths>;
};

type BindingPaths = ReadonlyMap<BindingKind['field'], readonly string[]>;

type TurboTaskInputs = { readonly inputs?: readonly string[] };

export function specPartProblems(
  dir: string,
  manifest: Pick<Manifest, 'specParts' | 'scripts'>
): readonly string[] {
  const scripts = manifest.scripts ?? {};
  if (scripts['test:spec'] === undefined) return [];
  const count = manifest.specParts;
  if (
    count === undefined ||
    !Number.isInteger(count) ||
    count < 1 ||
    count > MAX_SPEC_PARTS
  ) {
    return [
      `${dir}/package.json: specParts must be an integer from 1 to ${String(MAX_SPEC_PARTS)} — bun verify runs the suite as test:spec:0 … test:spec:<specParts - 1>`,
    ];
  }
  return [
    ...partScriptProblems(dir, scripts, count),
    ...missingPartProblems(dir, scripts, count),
  ];
}

function partScriptProblems(
  dir: string,
  scripts: Readonly<Record<string, string>>,
  count: number
): string[] {
  const out: string[] = [];
  for (const [name, script] of Object.entries(scripts)) {
    const match = /^test:spec:(\d+)$/.exec(name);
    if (match === null) continue;
    const index = Number(match[1]);
    const want = `${SPEC_RUNNER} --part ${String(index)}/${String(count)}`;
    if (index >= count) {
      out.push(
        `${dir}/package.json: "${name}" is past specParts (${String(count)}) — delete it`
      );
    } else if (script !== want) {
      out.push(`${dir}/package.json: "${name}" must be "${want}"`);
    }
  }
  return out;
}

function missingPartProblems(
  dir: string,
  scripts: Readonly<Record<string, string>>,
  count: number
): string[] {
  const out: string[] = [];
  for (let index = 0; index < count; index++) {
    if (scripts[`test:spec:${String(index)}`] === undefined) {
      out.push(
        `${dir}/package.json: "test:spec:${String(index)}" is missing — "${SPEC_RUNNER} --part ${String(index)}/${String(count)}"`
      );
    }
  }
  return out;
}

type ListItem = { readonly path: string; readonly directory: boolean };

function listEntries(dir: string, suffix: string): ListItem[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true })
    .sort((a, b) => a.name.localeCompare(b.name))
    .flatMap((entry): ListItem[] => {
      const path = join(dir, entry.name);
      if (entry.isDirectory())
        return entry.name === 'node_modules' ? [] : [{ path, directory: true }];
      return entry.name.endsWith(suffix) ? [{ path, directory: false }] : [];
    });
}

function listFiles(dir: string, suffix: string, out: string[] = []): string[] {
  const pending: ListItem[] = [{ path: dir, directory: true }];
  for (let step = 0; step < MAX_LISTED_ENTRIES; step++) {
    const item = pending.pop();
    if (item === undefined) return out;
    if (item.directory)
      pending.push(...listEntries(item.path, suffix).reverse());
    else out.push(item.path);
  }
  throw new RangeError(
    `listing ${dir} visited more than ${String(MAX_LISTED_ENTRIES)} entries`
  );
}

function stepFiles(dir: string): readonly string[] {
  return listFiles(join(REPO_ROOT, dir), '.ts')
    .map((file) => slashPath(relative(REPO_ROOT, file)))
    .filter(
      (file) => !file.endsWith('.test.ts') && !file.endsWith('/index.ts')
    );
}

function readSteps(files: readonly string[]): {
  readonly steps: ExtractedStep[];
  readonly problems: string[];
} {
  const steps: ExtractedStep[] = [];
  const problems: string[] = [];
  for (const file of files) {
    const extracted = extractSteps(
      readFileSync(join(REPO_ROOT, file), 'utf8'),
      file
    );
    steps.push(...extracted.steps);
    problems.push(...extracted.problems);
  }
  return { steps, problems };
}

export function sharedSteps(): {
  readonly steps: readonly ExtractedStep[];
  readonly problems: readonly string[];
} {
  return readSteps([`${SHARED_STEPS_DIR}/platform.ts`]);
}

function domainSpecPaths(domain: string, suffix: string): readonly string[] {
  const dir = join(REPO_ROOT, SPECS_DIR, domain);
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith(suffix))
    .map((entry) => `${SPECS_DIR}/${domain}/${entry.name}`)
    .sort();
}

export function domainFeaturePaths(domain: string): readonly string[] {
  return domainSpecPaths(domain, '.feature');
}

export function domainModelPaths(domain: string): readonly string[] {
  return domainSpecPaths(domain, '.qnt').filter(
    (path) => !path.endsWith('/events.qnt')
  );
}

const MODEL_BINDING = /\bmodel:\s*['"]([a-z0-9-]+)['"]/g;

function modelStem(path: string): string {
  return path.replace(/^.*\//, '').replace(/\.qnt$/, '');
}

function modelBindings(quintDir: string): Map<string, string[]> {
  const bindings = new Map<string, string[]>();
  for (const file of listFiles(join(REPO_ROOT, quintDir), '.ts')) {
    const rel = slashPath(relative(REPO_ROOT, file));
    for (const match of readFileSync(file, 'utf8').matchAll(MODEL_BINDING)) {
      const model = match[1] ?? '';
      bindings.set(model, [...(bindings.get(model) ?? []), rel]);
    }
  }
  return bindings;
}

function unboundModelProblems(
  path: string,
  bindings: ReadonlyMap<string, readonly string[]>,
  quintDir: string
): string[] {
  const stem = modelStem(path);
  const files = bindings.get(stem) ?? [];
  if (files.length === 0)
    return [
      `${path}: no binding — add bindQuintModel({ model: '${stem}', … }) under ${quintDir}/`,
    ];
  if (files.length > 1)
    return [`${path}: bound more than once (${files.join(', ')})`];
  return [];
}

function strayBindingProblems(
  models: readonly string[],
  bindings: ReadonlyMap<string, readonly string[]>,
  quintDir: string
): string[] {
  const stems = new Set(models.map((path) => modelStem(path)));
  return [...bindings].flatMap(([model, files]) =>
    existsSync(join(REPO_ROOT, quintDir, `${model}.qnt`)) || stems.has(model)
      ? []
      : [
          `${files.join(', ')}: binds model "${model}", which is not a specs/<domain>/${model}.qnt of this package's specDomains`,
        ]
  );
}

function modelProblems(
  dir: string,
  models: readonly string[]
): readonly string[] {
  const quintDir = `${dir}/tests/quint`;
  const bindings = modelBindings(quintDir);
  const indexProblems =
    models.length > 0 && !existsSync(join(REPO_ROOT, quintDir, 'index.ts'))
      ? [
          `${dir}: runs Quint models but has no tests/quint/index.ts (it loads every *.binding.ts and calls useQuintHarness)`,
        ]
      : [];
  return [
    ...indexProblems,
    ...models.flatMap((path) => unboundModelProblems(path, bindings, quintDir)),
    ...strayBindingProblems(models, bindings, quintDir),
  ];
}

function kindSpecs(
  kind: BindingKind,
  specDomains: readonly string[],
  liveDomains: readonly string[]
): readonly string[] {
  const domains =
    kind.field === 'objectives'
      ? [...new Set([...specDomains, ...liveDomains])]
      : specDomains;
  return domains.flatMap((domain) => domainSpecPaths(domain, kind.suffix));
}

function kindProblems(
  dir: string,
  kind: BindingKind,
  specs: readonly string[]
): readonly string[] {
  const bindingDir = join(REPO_ROOT, dir, 'tests', kind.dir);
  return bindingProblems({
    dir,
    kind,
    specs,
    files: listFiles(bindingDir, '.ts').map((file) => ({
      path: slashPath(relative(REPO_ROOT, file)),
      text: readFileSync(file, 'utf8'),
    })),
    hasEntry: existsSync(join(bindingDir, 'index.ts')),
  });
}

function readFeatures(domains: readonly string[]): readonly SpecFeature[] {
  return domains.flatMap((domain) =>
    domainFeaturePaths(domain).map((uri) =>
      parseFeature(readFileSync(join(REPO_ROOT, uri), 'utf8'), uri)
    )
  );
}

function resolveStepImport(
  specifier: string,
  byName: ReadonlyMap<string, string>,
  importer: string
): string | null {
  if (specifier.startsWith('.') && specifier.endsWith('.steps'))
    return posix.join(posix.dirname(importer), `${specifier}.ts`);
  const match = /^(@[a-z]+\/[a-z0-9-]+)\/([^/]+\.steps)$/.exec(specifier);
  if (match === null) return null;
  const dir = byName.get(match[1] ?? '');
  if (dir === undefined) return null;
  return `${dir}/src/${match[2] ?? ''}.ts`;
}

function packageDirs(): readonly string[] {
  const out: string[] = [];
  for (const tier of TIERS) {
    const tierDir = join(REPO_ROOT, tier);
    if (!existsSync(tierDir)) continue;
    for (const entry of readdirSync(tierDir, { withFileTypes: true })) {
      if (
        entry.isDirectory() &&
        existsSync(join(tierDir, entry.name, 'package.json'))
      ) {
        out.push(`${tier}/${entry.name}`);
      }
    }
  }
  return out.sort();
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function textOf(value: unknown, where: string): string {
  if (typeof value === 'string') return value;
  throw new TypeError(`${where} must be a string`);
}

function countOf(value: unknown, where: string): number {
  if (typeof value === 'number') return value;
  throw new TypeError(`${where} must be a number`);
}

function textsOf(value: unknown, where: string): string[] {
  if (!Array.isArray(value))
    throw new TypeError(`${where} must be an array of strings`);
  const items: unknown[] = value;
  return items.map((item) => textOf(item, where));
}

function textMapOf(value: unknown, where: string): Record<string, string> {
  if (!isRecord(value)) throw new TypeError(`${where} must be an object`);
  return Object.fromEntries(
    Object.entries(value).map(([key, item]): [string, string] => [
      key,
      textOf(item, `${where}.${key}`),
    ])
  );
}

function countMapOf(value: unknown, where: string): Record<string, number> {
  if (!isRecord(value)) throw new TypeError(`${where} must be an object`);
  return Object.fromEntries(
    Object.entries(value).map(([key, item]): [string, number] => [
      key,
      countOf(item, `${where}.${key}`),
    ])
  );
}

function fieldOf<T>(
  record: Record<string, unknown>,
  key: string,
  parse: (value: unknown, where: string) => T
): T | undefined {
  const value = record[key];
  return value === undefined ? undefined : parse(value, key);
}

function parseManifest(dir: string, value: unknown): Manifest {
  if (!isRecord(value))
    throw new TypeError(`${dir}/package.json must be a JSON object`);
  return {
    name: fieldOf(value, 'name', textOf),
    specDomains: fieldOf(value, 'specDomains', textsOf),
    liveDomains: fieldOf(value, 'liveDomains', textsOf),
    specParts: fieldOf(value, 'specParts', countOf),
    modelParts: fieldOf(value, 'modelParts', countOf),
    proofParts: fieldOf(value, 'proofParts', countOf),
    proofGroups: fieldOf(value, 'proofGroups', textsOf),
    phaseParts: fieldOf(value, 'phaseParts', countMapOf),
    scripts: fieldOf(value, 'scripts', textMapOf),
  };
}

function readManifest(dir: string): Manifest {
  return parseManifest(
    dir,
    JSON.parse(readFileSync(join(REPO_ROOT, dir, 'package.json'), 'utf8'))
  );
}

function packageNames(dirs: readonly string[]): Map<string, string> {
  const byName = new Map<string, string>();
  for (const dir of dirs) {
    const manifest = readManifest(dir);
    if (manifest.name !== undefined) byName.set(manifest.name, dir);
  }
  return byName;
}

function bindingPaths(
  specDomains: readonly string[],
  liveDomains: readonly string[]
): BindingPaths {
  return new Map(
    BINDING_KINDS.map((kind): [BindingKind['field'], readonly string[]] => [
      kind.field,
      kindSpecs(kind, specDomains, liveDomains),
    ])
  );
}

function pathsOf(
  paths: BindingPaths,
  field: BindingKind['field']
): readonly string[] {
  return paths.get(field) ?? [];
}

function stepImports(
  stepsEntry: string,
  byName: ReadonlyMap<string, string>,
  problems: string[]
): { readonly imports: readonly string[]; readonly sharedSteps: boolean } {
  const imports: string[] = [];
  let sharedSteps = false;
  const pending = [stepsEntry];
  const seen = new Set(pending);
  for (const entry of pending) {
    const source = readFileSync(join(REPO_ROOT, entry), 'utf8');
    const discovered = stepRegistrationGlobs(source).flatMap((pattern) =>
      [...new Bun.Glob(pattern).scanSync(join(REPO_ROOT, posix.dirname(entry)))]
        .filter((file) => file.endsWith('.steps.ts'))
        .sort()
        .map((file) => `./${slashPath(file).slice(0, -3)}`)
    );
    for (const specifier of [...extractStepImports(source), ...discovered]) {
      if (specifier.startsWith(SHARED_STEPS_IMPORT)) sharedSteps = true;
      const file = resolveStepImport(specifier, byName, entry);
      if (file === null || seen.has(file)) continue;
      if (!existsSync(join(REPO_ROOT, file))) {
        problems.push(
          `${entry}: imports ${specifier} but ${file} does not exist`
        );
        continue;
      }
      seen.add(file);
      imports.push(file);
      pending.push(file);
    }
  }
  return { imports, sharedSteps };
}

function stepsEntryOf(dir: string): string | null {
  const entryPath = `${dir}/tests/steps/index.ts`;
  return existsSync(join(REPO_ROOT, entryPath)) ? entryPath : null;
}

function specPackageOf(
  dir: string,
  context: PackageContext
): SpecPackage | null {
  const manifest = readManifest(dir);
  const specDomains = manifest.specDomains ?? [];
  const liveDomains = manifest.liveDomains ?? [];
  const domains = [...new Set([...specDomains, ...liveDomains])];
  if (domains.length === 0) return null;
  const stepsEntry = stepsEntryOf(dir);
  const own = readSteps([
    ...stepFiles(`${dir}/tests/steps`),
    ...stepFiles(`${dir}/src`).filter((file) => file.endsWith('.steps.ts')),
  ]);
  const models = domains.flatMap(domainModelPaths);
  const kinds = bindingPaths(specDomains, liveDomains);
  const live = liveDomains.length > 0;
  const objectives = objectivesFor(
    pathsOf(kinds, 'objectives'),
    context.liveObjectives,
    live
  );
  const problems: string[] = [
    ...own.problems,
    ...modelProblems(dir, models),
    ...BINDING_KINDS.flatMap((kind) =>
      kindProblems(
        dir,
        kind,
        kind.field === 'objectives' ? objectives : pathsOf(kinds, kind.field)
      )
    ),
  ];
  const linked =
    stepsEntry === null
      ? { imports: [], sharedSteps: false }
      : stepImports(stepsEntry, context.byName, problems);
  if (stepsEntry === null) {
    problems.push(`${dir}: runs spec domains but has no tests/steps/index.ts`);
  }
  return {
    name: manifest.name ?? dir,
    dir,
    domains,
    specDomains,
    liveDomains,
    features: featuresFor(readFeatures(domains), context.synthetic, live),
    definitions: own.steps,
    imports: linked.imports,
    sharedSteps: linked.sharedSteps,
    stepsEntry,
    models,
    decisions: pathsOf(kinds, 'decisions'),
    structures: pathsOf(kinds, 'structures'),
    objectives,
    problems,
  };
}

export function specPackages(): readonly SpecPackage[] {
  const dirs = packageDirs();
  const context: PackageContext = {
    byName: packageNames(dirs),
    synthetic: syntheticFeatures(),
    liveObjectives: liveObjectivePaths(),
  };
  return dirs.flatMap((dir) => {
    const pkg = specPackageOf(dir, context);
    return pkg === null ? [] : [pkg];
  });
}

function runnersBy(
  packages: readonly SpecPackage[],
  domainsOf: (pkg: SpecPackage) => readonly string[]
): Map<string, string[]> {
  const runners = new Map<string, string[]>();
  for (const pkg of packages) {
    for (const domain of domainsOf(pkg)) {
      runners.set(domain, [...(runners.get(domain) ?? []), pkg.name]);
    }
  }
  return runners;
}

function domainRunners(packages: readonly SpecPackage[]) {
  const runners = runnersBy(packages, (pkg) => pkg.domains);
  const campaigns = specCampaigns(REPO_ROOT);
  for (const campaign of campaigns) {
    runners.set(campaign.domain, [
      ...(runners.get(campaign.domain) ?? []),
      campaign.dir,
    ]);
  }
  return { campaigns, runners };
}

function contextEntryProblems(domain: string): string[] {
  const inner = readdirSync(join(REPO_ROOT, SPECS_DIR, domain), {
    withFileTypes: true,
  });
  return inner.flatMap((entry) => {
    const problem = contextEntryProblem(
      domain,
      entry.name,
      entry.isDirectory()
    );
    return problem === null ? [] : [problem];
  });
}

function ownerProblems(
  path: string,
  field: string,
  owners: readonly string[]
): string[] {
  return owners.length > 1
    ? [`${path}/: run by several packages' ${field} (${owners.join(', ')})`]
    : [];
}

type DomainOwners = {
  readonly runners: ReadonlyMap<string, readonly string[]>;
  readonly harnessRunners: ReadonlyMap<string, readonly string[]>;
  readonly liveRunners: ReadonlyMap<string, readonly string[]>;
};

function entryLayoutProblems(
  entry: { readonly name: string; readonly directory: boolean },
  owners: DomainOwners
): string[] {
  const { name } = entry;
  const { harnessRunners, liveRunners, runners } = owners;
  const path = `${SPECS_DIR}/${name}`;
  const rootProblem = specsRootEntryProblem(name, entry.directory);
  const out = rootProblem === null ? [] : [rootProblem];
  if (!entry.directory) return out;
  out.push(
    ...contextEntryProblems(name),
    ...unrunKindProblems(name, harnessRunners)
  );
  if ((runners.get(name) ?? []).length === 0) {
    out.push(
      `${path}/: no package lists "${name}" in its package.json specDomains or liveDomains`
    );
  }
  out.push(
    ...ownerProblems(path, 'specDomains', harnessRunners.get(name) ?? []),
    ...ownerProblems(path, 'liveDomains', liveRunners.get(name) ?? [])
  );
  return out;
}

function danglingDomainProblems(
  runners: ReadonlyMap<string, readonly string[]>,
  names: ReadonlySet<string>
): string[] {
  return [...runners].flatMap(([domain, owners]) =>
    names.has(domain)
      ? []
      : [
          `${owners.join(', ')}: lists "${domain}" but ${SPECS_DIR}/${domain}/ does not exist`,
        ]
  );
}

function specPartLayoutProblems(packages: readonly SpecPackage[]): string[] {
  return [
    ...packageDirs().flatMap((dir) => specPartProblems(dir, readManifest(dir))),
    ...packages.flatMap((pkg) => specPartInputProblems(pkg)),
  ];
}

function modelLayoutProblems(packages: readonly SpecPackage[]): string[] {
  return packages.flatMap((pkg) =>
    modelTaskProblems(
      pkg,
      readManifest(pkg.dir).scripts ?? {},
      turboTasks(pkg.dir)['verify:models']?.inputs,
      modelSplitOf(pkg.dir)
    )
  );
}

function featureDirProblems(): string[] {
  return packageDirs().flatMap((dir) =>
    existsSync(join(REPO_ROOT, dir, 'features'))
      ? [
          `${dir}/features: features live in ${SPECS_DIR}/<domain>/ — move them and list the domain in specDomains`,
        ]
      : []
  );
}

export function specsLayoutProblems(
  packages: readonly SpecPackage[]
): readonly string[] {
  const { campaigns, runners } = domainRunners(packages);
  const harnessRunners = runnersBy(packages, (pkg) => pkg.specDomains);
  const liveRunners = runnersBy(packages, (pkg) => pkg.liveDomains);
  const root = join(REPO_ROOT, SPECS_DIR);
  const present: readonly Dirent[] = existsSync(root)
    ? readdirSync(root, { withFileTypes: true })
    : [];
  const names = new Set(
    present.filter((entry) => entry.isDirectory()).map((entry) => entry.name)
  );
  return [
    ...campaignOwnershipProblems(campaigns, runners),
    ...present.flatMap((entry) =>
      entryLayoutProblems(
        { name: entry.name, directory: entry.isDirectory() },
        { runners, harnessRunners, liveRunners }
      )
    ),
    ...danglingDomainProblems(runners, names),
    ...specPartLayoutProblems(packages),
    ...modelLayoutProblems(packages),
    ...featureDirProblems(),
  ];
}

function unrunKindProblems(
  domain: string,
  harnessRunners: ReadonlyMap<string, readonly string[]>
): readonly string[] {
  if ((harnessRunners.get(domain) ?? []).length > 0) return [];
  return BINDING_KINDS.filter((kind) => kind.field !== 'objectives').flatMap(
    (kind) =>
      domainSpecPaths(domain, kind.suffix).map(
        (path) =>
          `${path}: no package lists "${domain}" in specDomains, and live runs verify no ${kind.noun}s — it would never run`
      )
  );
}

type TurboTasks = Readonly<Record<string, TurboTaskInputs>>;

function turboTaskOf(value: unknown, where: string): TurboTaskInputs {
  if (!isRecord(value)) throw new TypeError(`${where} must be an object`);
  const inputs = fieldOf(value, 'inputs', textsOf);
  return inputs === undefined ? {} : { inputs };
}

function turboTasks(dir: string): TurboTasks {
  const turbo = join(REPO_ROOT, dir, 'turbo.json');
  if (!existsSync(turbo)) return {};
  const parsed: unknown = JSON.parse(readFileSync(turbo, 'utf8'));
  const tasks = isRecord(parsed) ? parsed['tasks'] : undefined;
  if (!isRecord(tasks)) return {};
  return Object.fromEntries(
    Object.entries(tasks).map(([name, task]): [string, TurboTaskInputs] => [
      name,
      turboTaskOf(task, `${dir}/turbo.json tasks.${name}`),
    ])
  );
}

function specPartInputProblems(pkg: SpecPackage): readonly string[] {
  const tasks = turboTasks(pkg.dir);
  const root = turboTasks('');
  const parts = Object.keys(readManifest(pkg.dir).scripts ?? {}).filter(
    (name) => /^test:spec:\d+$/.test(name)
  );
  return [
    ...specInputProblems(join(REPO_ROOT, pkg.dir), REPO_ROOT),
    ...parts.flatMap((part) => {
      const inputs =
        resolvePackageTask(root[part], tasks[part] ?? {}).inputs ?? [];
      const input = `.cache/spec-inputs/part-${part.split(':').at(-1)}.json`;
      return inputs.includes(input)
        ? []
        : [
            `${pkg.dir}/turbo.json: ${part} inputs must include "${input}" so its assigned specs invalidate the verdict`,
          ];
    }),
  ];
}

type ModelSplit = {
  readonly count: number | undefined;
  readonly proofParts?: number;
  readonly proofGroups?: readonly string[];
  readonly phaseParts?: Readonly<Record<string, number>>;
  readonly inputsOf: (task: string) => readonly string[] | undefined;
};

const MODEL_TASK = /^verify:models:\d+(?::\d+)?$/;

function modelDomains(models: readonly string[]): readonly string[] {
  return [...new Set(models.map((uri) => uri.split('/')[1] ?? ''))].sort();
}

function unhashedModel(
  pkg: Pick<SpecPackage, 'dir' | 'name'>,
  task: string,
  taskInputs: readonly string[] | undefined,
  domains: readonly string[]
): readonly string[] {
  return domains.flatMap((domain) => {
    const input = `$TURBO_ROOT$/${SPECS_DIR}/${domain}/*.qnt`;
    return (taskInputs ?? []).includes(input)
      ? []
      : [
          `${pkg.dir}/turbo.json: ${task} inputs must include "${input}" so a model change re-verifies ${pkg.name}`,
        ];
  });
}

function modelSplitOf(dir: string): ModelSplit {
  const manifest = readManifest(dir);
  return {
    count: manifest.modelParts,
    ...(manifest.proofParts === undefined
      ? {}
      : { proofParts: manifest.proofParts }),
    ...(manifest.proofGroups === undefined
      ? {}
      : { proofGroups: manifest.proofGroups }),
    ...(manifest.phaseParts === undefined
      ? {}
      : { phaseParts: manifest.phaseParts }),
    inputsOf: (task) => turboTasks(dir)[task]?.inputs,
  };
}

function proofPartProblems(
  pkg: Pick<SpecPackage, 'dir' | 'name' | 'models'>,
  scripts: Readonly<Record<string, string>>,
  parts: ModelSplit
): readonly string[] {
  const count = parts.proofParts ?? 0;
  if (pkg.models.length !== 1) {
    return [
      `${pkg.dir}/package.json: proofParts splits the one model this package verifications — it has ${String(pkg.models.length)}`,
    ];
  }
  if (!Number.isInteger(count) || count < 2 || count > MAX_MODEL_PARTS) {
    return [
      `${pkg.dir}/package.json: proofParts must be an integer from 2 to ${String(MAX_MODEL_PARTS)}`,
    ];
  }
  const groups = resolveProofGroups(parts, count);
  if ('error' in groups) {
    return [`${pkg.dir}/package.json: ${groups.error}`];
  }
  return proofScriptProblems({
    pkg,
    scripts,
    parts,
    count,
    groups: groups.groups,
  });
}

function resolveProofGroups(
  parts: ModelSplit,
  count: number
): { readonly groups: readonly string[] } | { readonly error: string } {
  const declared = parts.proofGroups;
  if (declared === undefined) {
    return {
      groups: Array.from({ length: count }, (_, index) => String(index)),
    };
  }
  const covered: number[] = [];
  for (const [at, group] of declared.entries()) {
    const parsed = parsePhaseArg(`${group}/${String(count)}`);
    const canonical =
      parsed === null ? null : formatPhaseArg(parsed.indexes, count);
    if (parsed === null || canonical !== `${group}/${String(count)}`) {
      return {
        error: `proofGroups[${String(at)}] must be canonical phases inside ${String(count)}, like "0-3,5"`,
      };
    }
    covered.push(...parsed.indexes);
  }
  if (new Set(covered).size !== count || covered.length !== count) {
    return {
      error: `proofGroups must cover each of the ${String(count)} phases once`,
    };
  }
  return { groups: declared };
}

function proofScriptProblems(input: {
  readonly pkg: Pick<SpecPackage, 'dir' | 'name' | 'models'>;
  readonly scripts: Readonly<Record<string, string>>;
  readonly parts: ModelSplit;
  readonly count: number;
  readonly groups: readonly string[];
}): readonly string[] {
  const { pkg, scripts, parts, count, groups } = input;
  const domains = modelDomains(pkg.models);
  const out: string[] = [];
  if (scripts['verify:models'] !== undefined) {
    out.push(
      `${pkg.dir}/package.json: "verify:models" would verify every phase again — the ${String(groups.length)} tasks replace it; delete it`
    );
  }
  for (const [index, group] of groups.entries()) {
    const name = `verify:models:${String(index)}`;
    const want = `${MODELS_RUNNER} --phase ${group}/${String(count)}`;
    if (scripts[name] !== want)
      out.push(`${pkg.dir}/package.json: "${name}" must be "${want}"`);
    out.push(...unhashedModel(pkg, name, parts.inputsOf(name), domains));
  }
  const limit =
    parts.proofGroups === undefined
      ? `proofParts (${String(count)})`
      : `${String(groups.length)} proof groups`;
  for (const name of Object.keys(scripts)) {
    if (!MODEL_TASK.test(name)) continue;
    const index = Number(name.split(':')[2]);
    if (index >= groups.length) {
      out.push(
        `${pkg.dir}/package.json: "${name}" is past ${limit} — delete it`
      );
    }
  }
  return out;
}

function strayModelTask(
  name: string,
  count: number,
  phaseParts: ModelSplit['phaseParts']
): string | null {
  const pieces = name.split(':');
  const index = Number(pieces[2]);
  if (!Number.isInteger(index) || index >= count) {
    return `"${name}" is past modelParts (${String(count)}) — delete it`;
  }
  if (pieces.length !== 4) return null;
  const phases = phaseParts?.[String(index)];
  const phase = Number(pieces[3]);
  if (phases === undefined) {
    return `"${name}" is a phase of no split — declare phaseParts or delete it`;
  }
  if (!Number.isInteger(phase) || phase >= phases) {
    return `"${name}" is past phaseParts["${String(index)}"] (${String(phases)}) — delete it`;
  }
  return null;
}

function oneModelPart(input: {
  readonly pkg: Pick<SpecPackage, 'dir' | 'name'>;
  readonly scripts: Readonly<Record<string, string>>;
  readonly parts: ModelSplit;
  readonly index: number;
  readonly count: number;
  readonly domains: readonly string[];
}): readonly string[] {
  const { pkg, scripts, parts, index, count, domains } = input;
  const phases = parts.phaseParts?.[String(index)];
  if (phases === undefined) {
    const name = `verify:models:${String(index)}`;
    const want = `${MODELS_RUNNER} --part ${String(index)}/${String(count)}`;
    return [
      ...(scripts[name] === want
        ? []
        : [`${pkg.dir}/package.json: "${name}" must be "${want}"`]),
      ...unhashedModel(pkg, name, parts.inputsOf(name), domains),
    ];
  }
  if (!Number.isInteger(phases) || phases < 2) {
    return [
      `${pkg.dir}/package.json: phaseParts["${String(index)}"] must be an integer of at least 2`,
    ];
  }
  const whole = `verify:models:${String(index)}`;
  const out: string[] = [];
  if (scripts[whole] !== undefined) {
    out.push(
      `${pkg.dir}/package.json: "${whole}" would verify every phase again — the ${String(phases)} phases replace it; delete it`
    );
  }
  for (let phase = 0; phase < phases; phase++) {
    const name = `${whole}:${String(phase)}`;
    const want = `${MODELS_RUNNER} --part ${String(index)}/${String(count)} --phase ${String(phase)}/${String(phases)}`;
    if (scripts[name] !== want)
      out.push(`${pkg.dir}/package.json: "${name}" must be "${want}"`);
    out.push(...unhashedModel(pkg, name, parts.inputsOf(name), domains));
  }
  return out;
}

function noModelProblems(
  pkg: Pick<SpecPackage, 'dir' | 'name' | 'models'>,
  scripts: Readonly<Record<string, string>>,
  partNames: readonly string[]
): readonly string[] {
  const script = scripts['verify:models'];
  return [script === undefined ? [] : ['verify:models'], partNames]
    .flat()
    .map(
      (name) =>
        `${pkg.dir}/package.json: "${name}" verifies no Quint models — delete it`
    );
}

function proofSplitProblems(
  pkg: Pick<SpecPackage, 'dir' | 'name' | 'models'>,
  scripts: Readonly<Record<string, string>>,
  parts: ModelSplit
): readonly string[] {
  if (parts.count !== undefined) {
    return [
      `${pkg.dir}/package.json: proofParts replaces modelParts — delete one`,
    ];
  }
  return proofPartProblems(pkg, scripts, parts);
}

type ModelTaskScope = {
  readonly pkg: Pick<SpecPackage, 'dir' | 'name' | 'models'>;
  readonly scripts: Readonly<Record<string, string>>;
  readonly partNames: readonly string[];
  readonly domains: readonly string[];
};

function unsplitModelProblems(
  scope: ModelTaskScope,
  inputs: readonly string[] | undefined
): readonly string[] {
  const { pkg, scripts, partNames, domains } = scope;
  if (scripts['verify:models'] !== MODELS_RUNNER) {
    return [
      `${pkg.dir}/package.json: "verify:models" must be "${MODELS_RUNNER}" — it has Quint models to verify`,
    ];
  }
  return [
    ...partNames.map(
      (name) =>
        `${pkg.dir}/package.json: "${name}" is a part of no split — declare modelParts or delete it`
    ),
    ...unhashedModel(pkg, 'verify:models', inputs, domains),
  ];
}

function strayTaskProblems(
  pkg: Pick<SpecPackage, 'dir'>,
  partNames: readonly string[],
  count: number,
  phaseParts: ModelSplit['phaseParts']
): string[] {
  return partNames.flatMap((name) => {
    const stray = strayModelTask(name, count, phaseParts);
    return stray === null ? [] : [`${pkg.dir}/package.json: ${stray}`];
  });
}

function splitModelProblems(
  scope: ModelTaskScope,
  parts: ModelSplit,
  count: number
): readonly string[] {
  const { pkg, scripts, partNames, domains } = scope;
  const most = Math.min(MAX_MODEL_PARTS, pkg.models.length);
  if (!Number.isInteger(count) || count < 2 || count > most) {
    return [
      `${pkg.dir}/package.json: modelParts must be an integer from 2 to ${String(most)} — a part holds at least one of the package's ${String(pkg.models.length)} models`,
    ];
  }
  const out: string[] = [];
  if (scripts['verify:models'] !== undefined) {
    out.push(
      `${pkg.dir}/package.json: "verify:models" would verify every model again — the ${String(count)} parts replace it; delete it`
    );
  }
  out.push(...strayTaskProblems(pkg, partNames, count, parts.phaseParts));
  for (let index = 0; index < count; index++)
    out.push(...oneModelPart({ pkg, scripts, parts, index, count, domains }));
  return out;
}

export function modelTaskProblems(
  pkg: Pick<SpecPackage, 'dir' | 'name' | 'models'>,
  scripts: Readonly<Record<string, string>>,
  inputs: readonly string[] | undefined,
  parts?: ModelSplit
): readonly string[] {
  const partNames = Object.keys(scripts).filter((name) =>
    MODEL_TASK.test(name)
  );
  if (pkg.models.length === 0) return noModelProblems(pkg, scripts, partNames);
  if (parts?.proofParts !== undefined)
    return proofSplitProblems(pkg, scripts, parts);
  const scope: ModelTaskScope = {
    pkg,
    scripts,
    partNames,
    domains: modelDomains(pkg.models),
  };
  if (parts === undefined || parts.count === undefined)
    return unsplitModelProblems(scope, inputs);
  return splitModelProblems(scope, parts, parts.count);
}

export function importedSteps(
  pkg: SpecPackage,
  all: readonly SpecPackage[]
): ReadonlyMap<string, readonly ExtractedStep[]> {
  const out = new Map<string, readonly ExtractedStep[]>();
  for (const owner of all) {
    const steps = owner.definitions.filter((step) =>
      pkg.imports.includes(step.file)
    );
    if (steps.length > 0) out.set(owner.name, steps);
  }
  return out;
}

export function externalSteps(packages: readonly SpecPackage[]): {
  readonly steps: readonly ExtractedStep[];
  readonly problems: readonly string[];
} {
  const owned = new Set(
    packages.flatMap((pkg) => pkg.definitions.map((d) => d.file))
  );
  const files = [...new Set(packages.flatMap((pkg) => pkg.imports))]
    .filter((file) => !owned.has(file))
    .sort();
  return readSteps(files);
}
