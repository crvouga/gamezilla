// @io-wall-ok filesystem
import { type Dirent, existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, posix, relative } from 'node:path';
import type { PackageSpecs } from '@pkgs/gherkin-shared-ts/check';
import type { ExtractedStep } from '@pkgs/gherkin-shared-ts/extract';
import { extractStepImports } from '@pkgs/gherkin-shared-ts/extract';
import type { SpecFeature } from '@pkgs/gherkin-shared-ts/parse';
import { parseFeature } from '@pkgs/gherkin-shared-ts/parse';
import { slashPath } from '@pkgs/os-shared-ts/slash-path';
import { campaignOwnershipProblems, specCampaigns } from './spec-campaigns';
import { REPO_ROOT, SPECS_DIR } from './spec-constants';
import {
  domainFeaturePaths,
  domainModelPaths,
  domainSpecPaths,
  listFiles,
  readSteps,
  stepFiles,
} from './spec-files';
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
import {
  packageDirs,
  packageNames,
  readManifest,
  turboTasks,
} from './spec-manifests';
import { type ModelSplit, modelTaskProblems } from './spec-model-tasks';
import { specPartInputProblems, specPartProblems } from './spec-part-problems';
import { stepRegistrationGlobs } from './step-registration-globs';

export const SHARED_STEPS_DIR = 'libs/harness-ts/src';
const SHARED_STEPS_IMPORT = '@libs/harness-ts/platform';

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

type PackageContext = {
  readonly byName: ReadonlyMap<string, string>;
  readonly synthetic: ReturnType<typeof syntheticFeatures>;
  readonly liveObjectives: ReturnType<typeof liveObjectivePaths>;
};

type BindingPaths = ReadonlyMap<BindingKind['field'], readonly string[]>;

export function sharedSteps(): {
  readonly steps: readonly ExtractedStep[];
  readonly problems: readonly string[];
} {
  return readSteps([`${SHARED_STEPS_DIR}/platform.ts`]);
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
