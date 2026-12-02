#!/usr/bin/env bun
// @io-wall-ok filesystem process environment
import { spawn, spawnSync } from 'node:child_process';
import {
  existsSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { slashPath } from '@pkgs/os-shared-ts/slash-path';
import { findNamingViolations } from '../naming/naming-rules';
import { argumentBatches } from './argument-batches';
import { bannedWordViolations, isWordedFile } from './banned-words';
import { behaviorTestViolations } from './behavior-tests';
import type { WorkspacePackage } from './biome-scope';
import {
  dependencyClosure,
  scopedBiomeConfig,
  workspaceDeps,
} from './biome-scope';
import {
  DATA_TRANSPORT_REGISTRY,
  dataBoundaryViolations,
  dataSources,
  isDataGoverned,
} from './data-boundaries';
import {
  DATA_TRANSPORT_OWNERS,
  DATA_TRANSPORT_PACKAGES,
} from './data-transport-owners';
import { designProfile, designVocabularyViolations } from './design-vocabulary';
import { determinismLintViolations } from './determinism-lint';
import { isSourceOf } from './languages';
import { layoutStabilityViolations } from './layout-stability';
import { macrosOutsideCatalog } from './lingui-scope';
import { notificationIndependenceViolations } from './notification-independence';
import {
  biomeViolations,
  oxlintViolations,
  tsconfigViolations,
  wiringViolations,
  workflowViolations,
} from './p10-config-policy';
import { p10Violations } from './p10-lint';
import { thirdPartyPrefixes } from './p10-sources';
import { packageBoundaryViolations } from './package-boundaries';
import {
  isPlatformGoverned,
  platformBoundaryViolations,
  platformSources,
} from './platform-boundaries';
import { PLATFORM_EXCEPTIONS } from './platform-exceptions';
import { spawnedCliViolations } from './spawned-clis';
import { swiftFormatOk } from './swift-format';
import {
  packageScriptViolations,
  rootScriptViolations,
  taskCachingViolations,
} from './task-runner-policy';
import { tcProject, tcScopeViolations } from './tc-scope';
import { testScriptViolations } from './test-scripts';
import {
  packageToolchainViolations,
  rootToolchainViolations,
} from './toolchain-policy';
import { readTurboTasks } from './turbo-config';
import { unsettledQueryViolations } from './unsettled-queries';
import { unusedWorkspaceDependencies } from './unused-dependencies';

const REPO_ROOT = resolve(import.meta.dir, '../../..');
const PACKAGE_TIER = /^(apps|libs|pkgs)\//;

type PackageManifest = {
  name?: string;
  scripts?: Record<string, string>;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  optionalDependencies?: Record<string, string>;
  engines?: Record<string, string>;
  packageManager?: string;
  catalog?: Record<string, string>;
  specDomains?: readonly string[];
  category?: string;
  language?: string;
  wallModules?: Record<string, string>;
  externalDeclarations?: Record<
    string,
    { reads: readonly string[]; reason: string }
  >;
};

type SolidScope = {
  readonly dirs: readonly string[];
  readonly files: readonly string[];
  readonly reactivityDirs?: readonly string[];
  readonly noDestructureDirs?: readonly string[];
};

type BiomeFile = {
  readonly files?: { readonly includes?: readonly string[] };
  readonly [key: string]: unknown;
};

type MiseFile = {
  readonly tools?: Record<string, unknown>;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isString(value: unknown): value is string {
  return typeof value === 'string';
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every(isString);
}

function isStringRecord(value: unknown): value is Record<string, string> {
  return isRecord(value) && Object.values(value).every(isString);
}

function isOptional(
  value: unknown,
  check: (value: unknown) => boolean
): boolean {
  return value === undefined || check(value);
}

function isExternalDeclaration(value: unknown): boolean {
  return (
    isRecord(value) &&
    isStringArray(value['reads']) &&
    isString(value['reason'])
  );
}

function isExternalDeclarations(value: unknown): boolean {
  return isRecord(value) && Object.values(value).every(isExternalDeclaration);
}

function hasPackageIdentity(value: Record<string, unknown>): boolean {
  return (
    isOptional(value['name'], isString) &&
    isOptional(value['category'], isString) &&
    isOptional(value['language'], isString) &&
    isOptional(value['packageManager'], isString)
  );
}

function hasPackageDependencies(value: Record<string, unknown>): boolean {
  return (
    isOptional(value['scripts'], isStringRecord) &&
    isOptional(value['dependencies'], isStringRecord) &&
    isOptional(value['devDependencies'], isStringRecord) &&
    isOptional(value['optionalDependencies'], isStringRecord) &&
    isOptional(value['engines'], isStringRecord) &&
    isOptional(value['catalog'], isStringRecord)
  );
}

function hasPackageDeclarations(value: Record<string, unknown>): boolean {
  return (
    isOptional(value['specDomains'], isStringArray) &&
    isOptional(value['wallModules'], isStringRecord) &&
    isOptional(value['externalDeclarations'], isExternalDeclarations)
  );
}

function isPackageManifest(value: unknown): value is PackageManifest {
  return (
    isRecord(value) &&
    hasPackageIdentity(value) &&
    hasPackageDependencies(value) &&
    hasPackageDeclarations(value)
  );
}

function isSolidScope(value: unknown): value is SolidScope {
  return (
    isRecord(value) &&
    isStringArray(value['dirs']) &&
    isStringArray(value['files']) &&
    isOptional(value['reactivityDirs'], isStringArray) &&
    isOptional(value['noDestructureDirs'], isStringArray)
  );
}

function isBiomeFile(value: unknown): value is BiomeFile {
  return (
    isRecord(value) &&
    isOptional(
      value['files'],
      (files) => isRecord(files) && isOptional(files['includes'], isStringArray)
    )
  );
}

function isMiseFile(value: unknown): value is MiseFile {
  return isRecord(value) && isOptional(value['tools'], isRecord);
}

function schemaOf(value: unknown): string {
  return isRecord(value) && isString(value['$schema']) ? value['$schema'] : '';
}

function listFiles(pathspec: readonly string[]): readonly string[] | null {
  const result = spawnSync(
    'git',
    [
      'ls-files',
      '-z',
      '--cached',
      '--others',
      '--exclude-standard',
      ...pathspec,
    ],
    { cwd: REPO_ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }
  );
  if (result.status !== 0) return null;
  return result.stdout
    .split('\0')
    .filter((path) => path.length > 0 && existsSync(join(REPO_ROOT, path)));
}

function namingOk(paths: readonly string[]): boolean {
  const violations = findNamingViolations([...paths]);
  for (const v of violations) {
    console.error(
      `naming: ${v.kind} ${v.path} → ${v.suggested} (Markdown docs SCREAMING_SNAKE_CASE.md, everything else lower-kebab-case; fix with \`bun run naming:fix\`)`
    );
  }
  return violations.length === 0;
}

function run(tool: string, args: readonly string[]): Promise<boolean> {
  return new Promise((resolveRun) => {
    const child = spawn('bunx', [tool, ...args], {
      cwd: REPO_ROOT,
      stdio: 'inherit',
    });
    child.on('error', () => resolveRun(false));
    child.on('close', (code) => resolveRun(code === 0));
  });
}

function solidTargets(pkg: string): readonly string[] {
  const scope = readChecked(
    'libs/tools-harness-ts/port/solid-scope.json',
    isSolidScope
  );
  return [
    ...scope.dirs,
    ...scope.files,
    ...(scope.reactivityDirs ?? []),
    ...(scope.noDestructureDirs ?? []),
  ].filter((path) => path.startsWith(`${pkg}/`));
}

function readText(path: string): string | null {
  try {
    return readFileSync(path, 'utf8');
  } catch {
    return null;
  }
}

function readJsonValue(path: string): unknown {
  const value: unknown = JSON.parse(
    readFileSync(join(REPO_ROOT, path), 'utf8')
  );
  return value;
}

function readChecked<T>(
  path: string,
  check: (value: unknown) => value is T
): T {
  const value = readJsonValue(path);
  if (!check(value))
    throw new Error(`${path} does not have the expected shape`);
  return value;
}

function clean(
  pkg: string,
  reason: string,
  violations: readonly string[]
): boolean {
  if (violations.length === 0) return true;
  console.error(`${pkg}: ${reason}:\n  ${violations.join('\n  ')}`);
  return false;
}

function wordsOk(pkg: string, paths: readonly string[]): boolean {
  return clean(
    pkg,
    'banned words and debt markers (libs/tools-harness-ts/scripts/banned-words.ts)',
    bannedWordViolations({
      paths,
      files: paths.filter(isWordedFile).map((path) => ({
        path,
        text: readFileSync(join(REPO_ROOT, path), 'utf8'),
      })),
    })
  );
}

function designVocabularyOk(
  pkg: string,
  sources: readonly { path: string; text: string }[]
): boolean {
  const profile = designProfile(pkg);
  const ui = sources.some((source) => /\.(tsx|css)$/.test(source.path));
  return clean(
    pkg,
    'UI speaks the design vocabulary — screens compose @pkgs/ui-root-client-ts components, and every type role, surface, step and color is a token (libs/tools-harness-ts/scripts/design-vocabulary.ts)',
    profile === null || !ui ? [] : designVocabularyViolations(sources, profile)
  );
}

function unsettledQueriesOk(
  pkg: string,
  sources: readonly { path: string; text: string }[]
): boolean {
  return clean(
    pkg,
    'a screen must never draw before the local database has answered (libs/tools-harness-ts/scripts/unsettled-queries.ts)',
    unsettledQueryViolations(
      sources.map((s) => ({ path: `${pkg}/${s.path}`, text: s.text }))
    )
  );
}

function layoutStabilityOk(
  pkg: string,
  sources: readonly { path: string; text: string }[]
): boolean {
  return clean(
    pkg,
    'a region must hold its place while its data is pending — nothing on screen may move when it settles (libs/tools-harness-ts/scripts/layout-stability.ts)',
    layoutStabilityViolations(
      sources.map((s) => ({ path: `${pkg}/${s.path}`, text: s.text }))
    )
  );
}

function notificationIndependenceOk(
  pkg: string,
  sources: readonly { path: string; text: string }[]
): boolean {
  return clean(
    pkg,
    'notifications are hints: an adapter only verifies and calls its reconcile entry point, and no handler leaves an obligation in memory (libs/tools-harness-ts/scripts/notification-independence.ts)',
    notificationIndependenceViolations(
      sources.map((s) => ({ path: `${pkg}/${s.path}`, text: s.text }))
    )
  );
}

function platformBoundaryOk(
  pkg: string,
  sources: readonly { path: string; text: string }[]
): boolean {
  return clean(
    pkg,
    'native-quality platform boundary — gestures, viewport, history, haptics, platform detection and global listeners belong to the design system and the device port, not to this package (libs/tools-harness-ts/scripts/platform-boundaries.ts)',
    isPlatformGoverned(pkg)
      ? platformBoundaryViolations({
          pkgDir: pkg,
          files: platformSources(sources),
          exceptions: PLATFORM_EXCEPTIONS,
        })
      : []
  );
}

function dataBoundaryOk(
  pkg: string,
  sources: readonly { path: string; text: string }[]
): boolean {
  return clean(
    pkg,
    `data access is a query or a mutation, never a network call from a feature (docs/DATA_ACCESS.md); a file that must keep a network client is an entry with a category and a reason in ${DATA_TRANSPORT_REGISTRY}`,
    isDataGoverned(pkg)
      ? dataBoundaryViolations({
          pkgDir: pkg,
          files: dataSources(sources),
          owners: DATA_TRANSPORT_OWNERS,
          transportPackages: DATA_TRANSPORT_PACKAGES,
        })
      : []
  );
}

function workspacePackages(): ReadonlyMap<string, WorkspacePackage> {
  const packages = new Map<string, WorkspacePackage>();
  for (const tier of ['apps', 'libs', 'pkgs']) {
    for (const name of readdirSync(join(REPO_ROOT, tier))) {
      const dir = `${tier}/${name}`;
      const manifest = readText(join(REPO_ROOT, dir, 'package.json'));
      if (manifest === null) continue;
      const parsed: unknown = JSON.parse(manifest);
      if (!isPackageManifest(parsed))
        throw new Error(`${dir}/package.json does not have the expected shape`);
      if (parsed.name === undefined) continue;
      packages.set(parsed.name, { dir, deps: workspaceDeps(parsed) });
    }
  }
  return packages;
}

async function biomeOk(
  scope: string,
  keep: (
    packages: ReadonlyMap<string, WorkspacePackage>
  ) => ReadonlySet<string>,
  flags: readonly string[],
  targets: readonly string[]
): Promise<boolean> {
  const packages = workspacePackages();
  const config = scopedBiomeConfig(
    readChecked('biome.json', isBiomeFile),
    [...packages.values()].map((p) => p.dir),
    keep(packages)
  );
  const configPath = join(REPO_ROOT, `.biome-scope.${scope}.json`);
  writeFileSync(configPath, JSON.stringify(config));
  try {
    let ok = true;
    for (const batch of argumentBatches(targets)) {
      const batchOk = await run('biome', [
        'check',
        '--error-on-warnings',
        `--config-path=${configPath}`,
        ...flags,
        ...batch,
      ]);
      ok = batchOk && ok;
    }
    return ok;
  } finally {
    rmSync(configPath, { force: true });
  }
}

function externalTools(
  pkg: string,
  language: string | undefined,
  files: readonly string[]
): Promise<boolean>[] {
  const tools = [
    biomeOk(
      pkg.replaceAll('/', '-'),
      (packages) => dependencyClosure(packages, pkg),
      [],
      [pkg]
    ),
  ];
  const solid = solidTargets(pkg);
  if (solid.length > 0) tools.push(oxlintOk(pkg, solid));
  if (language === 'swift')
    tools.push(
      swiftFormatOk(
        pkg,
        files.filter((path) => isSourceOf('swift', path))
      )
    );
  return tools;
}

async function oxlintOk(
  pkg: string,
  targets: readonly string[]
): Promise<boolean> {
  const dir = join(REPO_ROOT, pkg);
  const manifest = readChecked(`${pkg}/package.json`, isPackageManifest);
  const project = tcProject(manifest.scripts?.['tc']);
  const local =
    project === null || existsSync(join(dir, 'tsconfig.json'))
      ? null
      : join(dir, 'jsconfig.json');
  if (local !== null) {
    writeFileSync(local, JSON.stringify({ extends: `./${project}` }));
  }
  try {
    const threads = process.env['VERIFY_LINT_THREADS'];
    return await run('oxlint', [
      '--deny-warnings',
      ...(threads ? [`--threads=${threads}`] : []),
      ...targets,
    ]);
  } finally {
    if (local !== null) rmSync(local, { force: true });
  }
}

function unusedDependenciesOk(
  pkg: string,
  language: string | undefined,
  pkgFiles: readonly string[] | null
): boolean {
  return clean(
    pkg,
    "declares workspace dependencies nothing in it uses — each reruns this package's verifications on every change to it; remove them",
    pkgFiles === null || language !== 'typescript'
      ? []
      : unusedWorkspaceDependencies(join(REPO_ROOT, pkg), pkgFiles)
  );
}

function powerOfTenOk(
  pkg: string,
  sources: readonly { path: string; text: string }[]
): boolean {
  return clean(
    pkg === '' ? '(root)' : pkg,
    'Power of 10 engineering standard — simple control flow, small functions, explicit failure handling (docs/POWER_OF_10.md)',
    p10Violations({
      sources: sources.map((source) => ({
        path: pkg === '' ? source.path : `${pkg}/${source.path}`,
        text: source.text,
      })),
      excludedPrefixes: thirdPartyPrefixes(REPO_ROOT),
    })
  );
}

function tsconfigsOk(owner: string, files: readonly string[]): boolean {
  return clean(
    owner === '' ? '(root)' : owner,
    'compiler options may never weaken the base (libs/tools-harness-ts/scripts/p10-config-policy.ts)',
    files
      .filter((path) => /(^|\/)tsconfig[^/]*\.json$/.test(path))
      .flatMap((path) =>
        tsconfigViolations(path, readFileSync(join(REPO_ROOT, path), 'utf8'))
      )
  );
}

function engineeringStandardOk(
  pkg: string,
  files: readonly string[] | null,
  modules: readonly SourceText[]
): boolean[] {
  return [powerOfTenOk(pkg, modules), tsconfigsOk(pkg, files ?? [])];
}

function enforcementConfigOk(): boolean {
  const workflows = new Map(
    ['verify-pr.yml', 'deploy.yml'].map((name) => [
      name,
      readFileSync(join(REPO_ROOT, '.github/workflows', name), 'utf8'),
    ])
  );
  return clean(
    '(root)',
    'the enforcement configuration must stay at full strength (libs/tools-harness-ts/scripts/p10-config-policy.ts)',
    [
      ...biomeViolations(readJsonValue('biome.json')),
      ...oxlintViolations(
        readFileSync(join(REPO_ROOT, 'oxlint.config.mts'), 'utf8')
      ),
      ...workflowViolations(workflows),
      ...wiringViolations(
        readFileSync(
          join(REPO_ROOT, 'libs/tools-harness-ts/scripts/lint-package.ts'),
          'utf8'
        )
      ),
    ]
  );
}

function determinismOk(
  pkg: string,
  manifest: PackageManifest,
  files: readonly { path: string; text: string }[]
): boolean {
  return clean(
    pkg,
    'nondeterminism enters only through declared boundaries — read docs/DETERMINISM.md for the pattern each message points to',
    determinismLintViolations({ root: REPO_ROOT, pkg, manifest, files })
  );
}

function toolchainOk(
  pkg: string,
  files: readonly string[] | null,
  sources: readonly { path: string; text: string }[]
): boolean {
  return clean(
    pkg,
    'toolchain policy — one canonical tool per responsibility (libs/tools-harness-ts/scripts/toolchain-policy.ts)',
    packageToolchainViolations({
      manifest: readChecked(`${pkg}/package.json`, isPackageManifest),
      paths: files ?? [],
      sources: sources.map((source) => ({
        path: `${pkg}/${source.path}`,
        text: source.text,
      })),
    })
  );
}

type SourceText = { readonly path: string; readonly text: string };

function readSources(pkg: string, paths: readonly string[]): SourceText[] {
  return paths.map((path) => ({
    path,
    text: readFileSync(join(REPO_ROOT, pkg, path), 'utf8'),
  }));
}

type PackageInput = {
  readonly pkg: string;
  readonly files: readonly string[] | null;
  readonly pkgFiles: readonly string[];
  readonly manifest: PackageManifest;
  readonly modules: readonly SourceText[];
  readonly sources: readonly SourceText[];
  readonly stylesheets: readonly SourceText[];
};

function sourceRules({
  pkg,
  files,
  pkgFiles,
  manifest,
  sources,
  stylesheets,
}: PackageInput): boolean[] {
  const scripts = manifest.scripts ?? {};
  const project = tcProject(scripts['tc']);
  return [
    files !== null && namingOk(files),
    wordsOk(pkg, files ?? []),
    clean(
      pkg,
      "Lingui macros outside the catalog sources render hashed ids in production — add the package's src dir to libs/tools-harness-ts/scripts/lingui-scope.ts",
      macrosOutsideCatalog(
        sources.map((s) => ({ path: `${pkg}/${s.path}`, text: s.text }))
      )
    ),
    unsettledQueriesOk(pkg, sources),
    layoutStabilityOk(pkg, [...sources, ...stylesheets]),
    notificationIndependenceOk(pkg, sources),
    unusedDependenciesOk(
      pkg,
      manifest.language,
      files === null ? null : pkgFiles
    ),
    toolchainOk(pkg, files, sources),
    clean(
      pkg,
      "every TypeScript file is type-checked by the package's `tc`",
      tcScopeViolations({
        tcScript: scripts['tc'],
        tsconfigText:
          project === null ? null : readText(join(REPO_ROOT, pkg, project)),
        files: pkgFiles,
      })
    ),
    clean(
      pkg,
      'test scripts must run every test the package owns, once, with no escape hatch',
      testScriptViolations({
        scripts,
        files: pkgFiles,
        specDomains: manifest.specDomains ?? [],
      })
    ),
    designVocabularyOk(pkg, [...sources, ...stylesheets]),
    platformBoundaryOk(pkg, sources),
    dataBoundaryOk(pkg, sources),
  ];
}

function policyRules({
  pkg,
  files,
  pkgFiles,
  manifest,
  sources,
  modules,
}: PackageInput): boolean[] {
  return [
    clean(
      pkg,
      'behavior tests are specs, and a package has one example app (README.md)',
      behaviorTestViolations({ files: pkgFiles })
    ),
    clean(
      pkg,
      '`bun run` puts only declared bins on PATH — declare every npm CLI the package spawns',
      spawnedCliViolations({ manifest, sources })
    ),
    clean(
      pkg,
      TASK_RUNNER_RULE,
      packageScriptViolations({ pkg, scripts: manifest.scripts ?? {} })
    ),
    ...engineeringStandardOk(pkg, files, modules),
    determinismOk(pkg, manifest, modules),
    clean(
      pkg,
      'package boundaries violated — turbo builds its graph from package.json, so this is a cache invalidation everywhere downstream',
      packageBoundaryViolations(join(REPO_ROOT, pkg), modules)
    ),
  ];
}

async function lintPackage(pkg: string): Promise<boolean> {
  const files = listFiles(['--', pkg]);
  const manifest = readChecked(`${pkg}/package.json`, isPackageManifest);
  const tools = externalTools(pkg, manifest.language, files ?? []);
  const pkgFiles = (files ?? []).map((path) => path.slice(pkg.length + 1));
  const modules = readSources(
    pkg,
    pkgFiles.filter((path) => /\.[cm]?[jt]sx?$/.test(path))
  );
  const sources = modules.filter(({ path }) => /\.tsx?$/.test(path));
  const stylesheets = readSources(
    pkg,
    pkgFiles.filter((path) => /\.css$/.test(path))
  );
  const input: PackageInput = {
    pkg,
    files,
    pkgFiles,
    manifest,
    modules,
    sources,
    stylesheets,
  };
  const results = [...sourceRules(input), ...policyRules(input)];
  return (await Promise.all(tools)).every(Boolean) && results.every(Boolean);
}

const TASK_RUNNER_RULE =
  'Turborepo is the only task runner (libs/tools-harness-ts/scripts/task-runner-policy.ts)';

const COMMAND_FILE =
  /^(\.github\/(workflows|actions)\/.+\.ya?ml|mise-tasks\/[^/]+|libs\/tools-harness-ts\/workspace\/[^/]+\.sh)$/;

function rootToolchainOk(files: readonly string[]): boolean {
  const mise: unknown = Bun.TOML.parse(
    readFileSync(join(REPO_ROOT, 'mise.toml'), 'utf8')
  );
  if (!isMiseFile(mise))
    throw new Error('mise.toml does not have the expected shape');
  const text = (path: string) => readFileSync(join(REPO_ROOT, path), 'utf8');
  return clean(
    '(root)',
    'toolchain policy — one canonical tool per responsibility (libs/tools-harness-ts/scripts/toolchain-policy.ts)',
    rootToolchainViolations({
      manifest: readChecked('package.json', isPackageManifest),
      miseTools: mise.tools ?? {},
      biomeSchema: schemaOf(readJsonValue('biome.json')),
      turboSchema: schemaOf(readJsonValue('turbo.json')),
      paths: files,
      commandFiles: files
        .filter((path) => COMMAND_FILE.test(path))
        .map((path) => ({ path, text: text(path) })),
    })
  );
}

function lintRoot(): Promise<boolean> {
  const all = listFiles([]);
  if (all === null) return Promise.resolve(false);
  const files = all.filter((path) => !PACKAGE_TIER.test(path));
  const scripts = readChecked('package.json', isPackageManifest).scripts ?? {};
  const tasks = readTurboTasks(REPO_ROOT);
  const rules = [
    namingOk(files),
    wordsOk('(root)', files),
    rootToolchainOk(files),
    tsconfigsOk('', files),
    enforcementConfigOk(),
    powerOfTenOk(
      '',
      files
        .filter((path) => /\.[cm]?[jt]sx?$/.test(path))
        .map((path) => ({
          path,
          text: readFileSync(join(REPO_ROOT, path), 'utf8'),
        }))
    ),
    clean('(root)', TASK_RUNNER_RULE, [
      ...rootScriptViolations({ scripts, tasks }),
      ...taskCachingViolations(tasks),
    ]),
  ];
  const ok = rules.every(Boolean);
  return biomeOk(
    'root',
    (packages) => dependencyClosure(packages, 'libs/tools-harness-ts'),
    ['--files-ignore-unknown=true', '--no-errors-on-unmatched'],
    files
  ).then((biome) => biome && ok);
}

const pkg = process.argv.includes('--root')
  ? ''
  : slashPath(relative(REPO_ROOT, process.cwd()));
const ok = await (pkg === '' ? lintRoot() : lintPackage(pkg));
process.exit(ok ? 0 : 1);
