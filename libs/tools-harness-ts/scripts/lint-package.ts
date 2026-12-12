#!/usr/bin/env bun
// @io-wall-ok filesystem process
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { evaluatePackageSrp } from '@libs/srp-lint-harness-ts/evaluate';
import { WORKSPACE_SRP_RATCHET } from '@libs/srp-lint-harness-ts/ratchet';
import { slashPath } from '@pkgs/os-shared-ts/slash-path';
import {
  ALLOWED_MARKDOWN_BYTES,
  byteBudgetErrors,
  danglingDocReferenceErrors,
  HARNESS_CONFIG_PATHS,
  inlineInstructionErrors,
  unstructuredTextPathErrors,
} from './agent-text';
import { behaviorTestViolations } from './behavior-tests';
import { directDependencies } from './biome-scope';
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
import { isSourceOf } from './languages';
import { macrosOutsideCatalog } from './lingui-scope';
import {
  listFiles,
  REPO_ROOT,
  readChecked,
  readJsonValue,
  readSources,
  readText,
  type SourceText,
} from './lint-package-inputs';
import { biomeOk, oxlintOk, solidTargets } from './lint-package-runners';
import {
  isMiseFile,
  isPackageManifest,
  type PackageManifest,
  schemaOf,
} from './lint-package-shapes';
import {
  clean,
  designVocabularyOk,
  determinismOk,
  intlFormattersOk,
  layoutStabilityOk,
  namingOk,
  notificationIndependenceOk,
  platformBoundaryOk,
  solidScopeOk,
  sourceCommentsOk,
  sqlPerfOk,
  sqlVerifyOk,
  toolchainOk,
  tsconfigsOk,
  unsettledQueriesOk,
  unusedDependenciesOk,
  wordsOk,
} from './lint-package-source-rules';
import {
  BLOCKING_WORKFLOWS,
  biomeViolations,
  oxlintViolations,
  wiringViolations,
  workflowViolations,
} from './p10-config-policy';
import { p10Violations } from './p10-lint';
import { packageBoundaryViolations } from './package-boundaries';
import { spawnedCliViolations } from './spawned-clis';
import { swiftFormatOk } from './swift-format';
import {
  packageScriptViolations,
  rootScriptViolations,
  taskCachingViolations,
} from './task-runner-policy';
import { tcProject, tcScopeViolations } from './tc-scope';
import { testScriptViolations } from './test-scripts';
import { rootToolchainViolations } from './toolchain-policy';
import { readTurboTasks } from './turbo-config';

const PACKAGE_TIER = /^(apps|libs|pkgs)\//;

function dataBoundaryOk(
  pkg: string,
  sources: readonly { path: string; text: string }[]
): boolean {
  return clean(
    pkg,
    `data access is a query or a mutation, never a network call from a feature (libs/tools-harness-ts/scripts/data-boundaries.ts); a file that must keep a network client is an entry with a category and a reason in ${DATA_TRANSPORT_REGISTRY}`,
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

function externalTools(
  pkg: string,
  language: string | undefined,
  files: readonly string[]
): Promise<boolean>[] {
  const tools = [
    biomeOk({
      scope: pkg.replaceAll('/', '-'),
      keep: (packages) => directDependencies(packages, pkg),
      flags: [],
      targets: [pkg],
      targetDir: pkg,
      files,
    }),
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

function powerOfTenOk(
  pkg: string,
  sources: readonly { path: string; text: string }[]
): boolean {
  return clean(
    pkg === '' ? '(root)' : pkg,
    'Power of 10 engineering standard — simple control flow, small functions, explicit failure handling (libs/tools-harness-ts/scripts/p10-rules.ts)',
    p10Violations({
      sources: sources.map((source) => ({
        path: pkg === '' ? source.path : `${pkg}/${source.path}`,
        text: source.text,
      })),
    })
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
    BLOCKING_WORKFLOWS.map((name) => [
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

type PackageInput = {
  readonly pkg: string;
  readonly files: readonly string[] | null;
  readonly pkgFiles: readonly string[];
  readonly manifest: PackageManifest;
  readonly modules: readonly SourceText[];
  readonly sources: readonly SourceText[];
  readonly stylesheets: readonly SourceText[];
};

function harnessConfigTexts(): ReadonlyMap<string, string> {
  const configs = new Map<string, string>();
  for (const path of HARNESS_CONFIG_PATHS) {
    const full = join(REPO_ROOT, path);
    if (existsSync(full)) configs.set(path, readFileSync(full, 'utf8'));
  }
  return configs;
}

function unstructuredTextOk(
  scope: string,
  files: readonly string[],
  checkBudgets: boolean
): boolean {
  const sizes = new Map<string, number>();
  if (checkBudgets) {
    for (const path of Object.keys(ALLOWED_MARKDOWN_BYTES)) {
      const full = join(REPO_ROOT, path);
      if (existsSync(full)) sizes.set(path, statSync(full).size);
    }
  }
  return clean(
    scope,
    'unstructured text is forbidden outside the legal and structured-data allowlist (libs/tools-harness-ts/scripts/agent-text.ts)',
    [
      ...unstructuredTextPathErrors(files),
      ...byteBudgetErrors(sizes),
      ...(checkBudgets ? inlineInstructionErrors(harnessConfigTexts()) : []),
    ]
  );
}

function isDocRefExtraFile(path: string): boolean {
  return (
    path.endsWith('.grit') ||
    path.endsWith('assurance-case.json') ||
    path === 'formal/tla/manifest.json'
  );
}

function danglingDocsOk(
  pkg: string,
  pkgFiles: readonly string[],
  modules: readonly SourceText[]
): boolean {
  const extra = readSources(pkg, pkgFiles.filter(isDocRefExtraFile));
  const files = [...modules, ...extra].map((file) => ({
    path: `${pkg}/${file.path}`,
    text: file.text,
  }));
  return clean(
    pkg,
    'dangling reference to removed documentation (libs/tools-harness-ts/scripts/agent-text.ts)',
    danglingDocReferenceErrors(files)
  );
}

function packageCommentsOk(input: PackageInput): boolean {
  const { pkg, pkgFiles, modules, stylesheets } = input;
  const configs = readSources(
    pkg,
    pkgFiles.filter((path) => /\.ya?ml$/.test(path))
  );
  return sourceCommentsOk(
    pkg,
    [...modules, ...stylesheets, ...configs].map((file) => ({
      path: `${pkg}/${file.path}`,
      text: file.text,
    }))
  );
}

function sourceRules(input: PackageInput): boolean[] {
  const { pkg, files, pkgFiles, manifest, modules, sources, stylesheets } =
    input;
  const scripts = manifest.scripts ?? {};
  const project = tcProject(scripts['tc']);
  return [
    files !== null && namingOk(files),
    files !== null && unstructuredTextOk(pkg, files, false),
    danglingDocsOk(pkg, pkgFiles, modules),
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
    intlFormattersOk(pkg, sources),
    sqlPerfOk(pkg, sources),
    sqlVerifyOk(pkg, sources),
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
    packageCommentsOk(input),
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
      'behavior tests are specs, and a package has one example app (libs/tools-harness-ts/scripts/behavior-tests.ts)',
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
    clean(
      pkg,
      'single responsibility & anti-slop standard — one package, one module, one function, one reason to change (libs/srp-lint-harness-ts)',
      evaluatePackageSrp({
        target: { pkg, manifest, modules },
        ratchet: WORKSPACE_SRP_RATCHET,
      })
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
  /^(\.github\/(?:workflows\/(?!.+\.lock\.yml$).+|actions\/.+)\.ya?ml|mise-tasks\/[^/]+|libs\/tools-harness-ts\/workspace\/[^/]+\.sh)$/;

const GENERATED_WORKFLOW_LOCK = /^\.github\/workflows\/[^/]+\.lock\.yml$/;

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
        .filter(
          (path) =>
            COMMAND_FILE.test(path) && !GENERATED_WORKFLOW_LOCK.test(path)
        )
        .map((path) => ({ path, text: text(path) })),
    })
  );
}

const BIOME_ROOT_FILE = /\.(?:[cm]?[jt]sx?|jsonc?|css|grit|html)$/;

function lintRoot(): Promise<boolean> {
  const all = listFiles([]);
  if (all === null) return Promise.resolve(false);
  const files = all.filter((path) => !PACKAGE_TIER.test(path));
  const biomeFiles = files.filter((path) => BIOME_ROOT_FILE.test(path));
  const biomePromise = biomeOk({
    scope: 'root',
    keep: () => new Set<string>(),
    flags: ['--files-ignore-unknown=true', '--no-errors-on-unmatched'],
    targets: biomeFiles,
    targetDir: '',
    files: biomeFiles,
  });
  const scripts = readChecked('package.json', isPackageManifest).scripts ?? {};
  const tasks = readTurboTasks(REPO_ROOT);
  const rules = [
    namingOk(files),
    unstructuredTextOk('(root)', files, true),
    wordsOk('(root)', files),
    rootToolchainOk(files),
    tsconfigsOk('', files),
    enforcementConfigOk(),
    solidScopeOk(),
    sourceCommentsOk(
      '(root)',
      files
        .filter((path) => /\.(?:[cm]?[jt]sx?|css|ya?ml)$/.test(path))
        .map((path) => ({
          path,
          text: readFileSync(join(REPO_ROOT, path), 'utf8'),
        }))
    ),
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
  return biomePromise.then((biome) => biome && ok);
}

const pkg = process.argv.includes('--root')
  ? ''
  : slashPath(relative(REPO_ROOT, process.cwd()));
const ok = await (pkg === '' ? lintRoot() : lintPackage(pkg));
process.exit(ok ? 0 : 1);
