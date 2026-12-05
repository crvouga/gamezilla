// @io-wall-ok filesystem

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { isBuiltin } from 'node:module';
import { join, posix } from 'node:path';
import { slashPath } from '@pkgs/os-shared-ts/slash-path';
import {
  languageViolations,
  nativeGraphViolations,
  nativeSourceViolations,
} from './language-boundaries';
import {
  gameDomainViolations,
  gameIdentityViolations,
  gamePluginViolations,
  gameViolations,
} from './package-game-rules';
import {
  categoryOf,
  compact,
  type Manifest,
  type ModuleFile,
  readManifest,
} from './package-manifest';
import { CATEGORIES, type Category, categoryOfName } from './package-names';
import { privatePackageImports } from './private-package-imports';
import { isProductionSource } from './production-source';
import { type SourceImport, sourceImports } from './source-imports';

const ALLOWED: Readonly<Record<Category, readonly Category[]>> = {
  isomorphic: ['isomorphic'],
  client: ['client', 'isomorphic'],
  server: ['server', 'isomorphic'],
  harness: ['harness', 'client', 'server', 'isomorphic'],
};

const CLIENT_ONLY =
  /^(solid-js|@solidjs\/|prosemirror-|web-vitals|workbox-window|happy-dom|@happy-dom\/|@testing-library\/)/;
const SERVER_ONLY =
  /^(node:|bun$|bun:sqlite|pg$|better-sqlite3|hono(?:$|\/(?!client$))|@hono\/|stripe$|@aws-sdk\/|embedded-postgres|ffmpeg-static|sharp$|onnxruntime-node|cloudflare:)/;

const CLIENT_TEST_PRELOAD_PACKAGES: ReadonlySet<string> = new Set([
  '@pkgs/bun-test-solid-client-ts',
]);

const PLATFORM = ['auth', 'app-config', 'permissions', 'test-ids'] as const;

const SUBS = [
  'battleship',
  'billing',
  'chess',
  'connect-four',
  'friends',
  'games',
  'hearts',
  'light-cycles',
  'notifications',
  'numberlink',
  'pong',
  'profile',
  'quoridor',
  'search',
  'sokoban',
  'spaces',
  'user-search',
  'word-tiles',
] as const;

const COMPOSITION_ROOT = 'runtime';

const SHELLS = ['app', 'harness'] as const;

const FAMILIES = [
  ...PLATFORM,
  ...SUBS,
  COMPOSITION_ROOT,
  ...SHELLS,
  'sub',
].sort((a, b) => b.length - a.length);

export function familyOf(name: string): string | undefined {
  if (!name.startsWith('@libs/')) return undefined;
  const rest = name.slice('@libs/'.length);
  return FAMILIES.find((f) => rest === f || rest.startsWith(`${f}-`));
}

type Rule = {
  readonly forbidden: ReadonlySet<string>;
  readonly why: string;
};

const SHELL_RULE: Rule = {
  forbidden: new Set([...SUBS, COMPOSITION_ROOT]),
  why: "the shell is what a sub's own spec boots; naming a sub here puts every sub in every sub's build graph. Contribute through the SubClient / SubServer fold instead, or declare a port the composition root fills.",
};

const SUB_RULE: Rule = {
  forbidden: new Set([COMPOSITION_ROOT]),
  why: 'a sub must not import the composition root — that inverts the fold and drags every other sub in with it.',
};

const RULES: ReadonlyMap<string, Rule> = new Map([
  ...SHELLS.map((f) => [f, SHELL_RULE] as const),
  ...[...SUBS, ...PLATFORM].map((f) => [f, SUB_RULE] as const),
  [
    'sub',
    {
      forbidden: new Set([...SUBS, COMPOSITION_ROOT, ...SHELLS]),
      why: 'the manifest algebra is generic over what subs declare; it may not know a product sub, nor the shells that fold them.',
    },
  ],
]);

export function familyMayDependOn(family: string, dependency: string): boolean {
  const rule = RULES.get(family);
  if (rule === undefined) return true;
  return !rule.forbidden.has(dependency);
}

const MAX_PACKAGE_ENTRIES = 1_000_000;

type ImportContext = {
  readonly packageName: string;
  readonly path: string;
  readonly category: Category;
  readonly rule: Rule | undefined;
};

function dependencyOf(specifier: string): string | undefined {
  return /^(@(?:apps|libs|pkgs)\/[^/]+)/.exec(specifier)?.[1];
}

function leavesPackageViolation(
  path: string,
  specifier: string
): string | undefined {
  if (!specifier.startsWith('.') || !isProductionSource(path)) return undefined;
  const target = posix.join(posix.dirname(path), specifier);
  return target === '..' || target.startsWith('../')
    ? `${path}: ${specifier} leaves the package; import through the owning package's exports`
    : undefined;
}

function forbiddenFamilyImportViolation(
  context: ImportContext,
  dep: string | undefined
): string | undefined {
  if (!dep || !context.rule?.forbidden.has(familyOf(dep) ?? ''))
    return undefined;
  return `${context.path} imports ${dep}: ${context.rule.why}`;
}

function categoryImportViolation(
  reference: SourceImport,
  context: ImportContext,
  dep: string | undefined
): string | undefined {
  const depCategory = dep === undefined ? undefined : categoryOfName(dep);
  if (
    depCategory === undefined ||
    ALLOWED[context.category].includes(depCategory)
  )
    return undefined;
  const rpcType =
    reference.typeOnly &&
    context.category === 'client' &&
    depCategory === 'server';
  return rpcType
    ? undefined
    : `${context.path}: ${context.category} source imports ${depCategory} ${dep}`;
}

function isClientPreload(context: ImportContext): boolean {
  return (
    CLIENT_TEST_PRELOAD_PACKAGES.has(context.packageName) ||
    /-preload\.[cm]?[jt]sx?$/.test(context.path)
  );
}

function isNodeBuiltinSpecifier(spec: string): boolean {
  return !spec.includes(':') && isBuiltin(spec);
}

function isomorphicLoadViolation(
  path: string,
  spec: string
): string | undefined {
  const loadsPlatform =
    isNodeBuiltinSpecifier(spec) ||
    CLIENT_ONLY.test(spec) ||
    SERVER_ONLY.test(spec);
  return loadsPlatform
    ? `${path} loads ${spec}, which does not run everywhere`
    : undefined;
}

function clientLoadViolation(
  spec: string,
  context: ImportContext
): string | undefined {
  if (isClientPreload(context)) return undefined;
  return isNodeBuiltinSpecifier(spec) || SERVER_ONLY.test(spec)
    ? `${context.path}: client source loads server-only ${spec}`
    : undefined;
}

function platformLoadViolation(
  reference: SourceImport,
  context: ImportContext
): string | undefined {
  if (reference.typeOnly) return undefined;
  const spec = reference.specifier;
  if (context.category === 'isomorphic')
    return isomorphicLoadViolation(context.path, spec);
  if (context.category === 'client') return clientLoadViolation(spec, context);
  if (context.category === 'server' && CLIENT_ONLY.test(spec))
    return `${context.path}: server source loads client-only ${spec}`;
  return undefined;
}

function sourceImportViolation(
  reference: SourceImport,
  context: ImportContext
): string | undefined {
  const spec = reference.specifier;
  const dep = dependencyOf(spec);
  return (
    leavesPackageViolation(context.path, spec) ??
    forbiddenFamilyImportViolation(context, dep) ??
    categoryImportViolation(reference, context, dep) ??
    platformLoadViolation(reference, context)
  );
}

const DEPENDENCY_FIELDS = ['dependencies', 'devDependencies'] as const;

function forbiddenDeclarationViolation(
  dep: string,
  rule: Rule | undefined
): string | undefined {
  if (!rule?.forbidden.has(familyOf(dep) ?? '')) return undefined;
  return `package.json declares ${dep}: ${rule.why}`;
}

type CategoryContext = {
  readonly category: Category;
  readonly rule: Rule | undefined;
  readonly neutral: ReadonlySet<string> | undefined;
};

function workspaceLinkViolation(
  field: (typeof DEPENDENCY_FIELDS)[number],
  dep: string,
  version: string,
  context: CategoryContext
): string | undefined {
  if (!version.startsWith('workspace:') || !/^@(apps|libs|pkgs)\//.test(dep))
    return undefined;
  const depCategory = categoryOfName(dep);
  if (depCategory === undefined)
    return context.neutral?.has(dep)
      ? undefined
      : `${field} names ${dep}, whose name spells no category`;
  if (depCategory === 'harness' && context.category !== 'harness')
    return `${field} names harness ${dep}: only a harness depends on a harness`;
  if (
    field === 'dependencies' &&
    !ALLOWED[context.category].includes(depCategory)
  )
    return `${context.category} package depends on ${depCategory} ${dep}`;
  return undefined;
}

function declaredDependencyViolations(
  manifest: Manifest,
  context: CategoryContext
): string[] {
  return DEPENDENCY_FIELDS.flatMap((field) =>
    Object.entries(manifest[field] ?? {}).flatMap(([dep, version]) =>
      compact([
        forbiddenDeclarationViolation(dep, context.rule),
        workspaceLinkViolation(field, dep, version, context),
      ])
    )
  );
}

function componentSliceNames(
  sources: readonly ModuleFile[]
): Set<string | undefined> {
  return new Set(
    sources
      .filter((file) => /^src\/[^/]+\/index\.tsx$/.test(file.path))
      .map((file) => file.path.split('/')[1])
  );
}

function isComponentSlice(
  path: string,
  tier: string,
  category: Category,
  componentSlices: ReadonlySet<string | undefined>
): boolean {
  return (
    category === 'client' &&
    tier === 'pkgs' &&
    /^src\/[^/]+\/[^/]+$/.test(path) &&
    componentSlices.has(path.split('/')[1])
  );
}

function flatSourceViolation(
  path: string,
  componentSlice: boolean
): string | undefined {
  if (
    !path.startsWith('src/') ||
    !path.slice(4).includes('/') ||
    componentSlice
  )
    return undefined;
  return `${path}: src must be flat; split a vertical slice into its own package`;
}

export function categoryViolations(
  manifest: Manifest,
  options: {
    readonly tier: string;
    readonly sources: readonly ModuleFile[];
    readonly neutral?: ReadonlySet<string>;
  }
): readonly string[] {
  const category = categoryOf(manifest);
  if (category === undefined) {
    return [
      `package.json declares no category (one of ${CATEGORIES.join(', ')})`,
    ];
  }
  const context: CategoryContext = {
    category,
    rule: RULES.get(familyOf(manifest.name ?? '') ?? ''),
    neutral: options.neutral,
  };
  const componentSlices = componentSliceNames(options.sources);
  return [
    ...declaredDependencyViolations(manifest, context),
    ...options.sources.flatMap((file) => [
      ...compact([
        flatSourceViolation(
          file.path,
          isComponentSlice(file.path, options.tier, category, componentSlices)
        ),
      ]),
      ...sourceImports(file.text, file.path).flatMap((reference) =>
        compact([
          sourceImportViolation(reference, {
            packageName: manifest.name ?? '',
            path: file.path,
            category,
            rule: context.rule,
          }),
        ])
      ),
    ]),
  ];
}

function declaredGameApiViolations(
  manifest: Manifest,
  name: string,
  modules: ReadonlySet<string>
): string[] {
  const api = manifest.gameApi;
  if (api === undefined) return [];
  return compact([
    api.length > 0 && manifest.gameRegistry === true
      ? `${name} offers a game API and composes concrete games: framework contracts must receive games through ports, never a registry`
      : undefined,
    manifest.game === undefined
      ? undefined
      : `${name} is a game of ${manifest.game} and declares a game API: only framework packages offer one`,
    ...api
      .filter((module) => !modules.has(module))
      .map(
        (module) =>
          `gameApi lists "${module}", which ${name} does not have (src/${module}.ts): list only modules a game may import`
      ),
  ]);
}

function gameApiImportViolation(
  path: string,
  specifier: string,
  workspace: ReadonlyMap<string, Manifest>
): string | undefined {
  const match = /^(@(?:libs|pkgs)\/[^/]+)\/(.+)$/.exec(specifier);
  if (match === null) return undefined;
  const [, dependency = '', module = ''] = match;
  const api = workspace.get(dependency)?.gameApi;
  if (api === undefined || api.includes(module)) return undefined;
  return `${path}: imports ${specifier}, which is ${dependency}'s own implementation, not its game API (${api.length === 0 ? 'it offers games none' : api.join(', ')}). A game depends on what the framework promises: use a public module, add a focused read, action or fixture helper to one, or move a test of the framework's own behaviour into the framework`;
}

function importedGameApiViolations(
  sources: readonly ModuleFile[],
  workspace: ReadonlyMap<string, Manifest>
): string[] {
  return sources.flatMap((file) =>
    sourceImports(file.text, file.path).flatMap(({ specifier }) =>
      compact([gameApiImportViolation(file.path, specifier, workspace)])
    )
  );
}

export function gameApiViolations(
  manifest: Manifest,
  options: {
    readonly workspace: ReadonlyMap<string, Manifest>;
    readonly modules: ReadonlySet<string>;
    readonly sources: readonly ModuleFile[];
  }
): readonly string[] {
  const name = manifest.name ?? '';
  return [
    ...declaredGameApiViolations(manifest, name, options.modules),
    ...(manifest.game === undefined
      ? []
      : importedGameApiViolations(options.sources, options.workspace)),
  ];
}

function workspaceManifests(pkgDir: string): {
  readonly byName: ReadonlyMap<string, Manifest>;
  readonly byDir: ReadonlyMap<string, string>;
} {
  const root = join(pkgDir, '..', '..');
  const byName = new Map<string, Manifest>();
  const byDir = new Map<string, string>();
  for (const tier of ['apps', 'libs', 'pkgs']) {
    const dir = join(root, tier);
    if (!existsSync(dir)) continue;
    for (const entry of readdirSync(dir)) {
      const file = join(dir, entry, 'package.json');
      if (!existsSync(file)) continue;
      const other = readManifest(file);
      if (other?.name === undefined) continue;
      byName.set(other.name, other);
      byDir.set(`${tier}/${entry}`, other.name);
    }
  }
  return { byName, byDir };
}

const NOT_OWNED = new Set([
  'node_modules',
  '.cache',
  '.turbo',
  '.build',
  'xcuserdata',
]);

type DirectoryEntry = { readonly path: string; readonly isDirectory: boolean };

function entriesOf(dir: string, prefix: string): DirectoryEntry[] {
  return readdirSync(join(dir, prefix), { withFileTypes: true })
    .filter((entry) => !NOT_OWNED.has(entry.name))
    .map((entry) => ({
      path: prefix === '' ? entry.name : `${prefix}/${entry.name}`,
      isDirectory: entry.isDirectory(),
    }));
}

function packageFiles(dir: string): string[] {
  const out: string[] = [];
  const pending = entriesOf(dir, '').reverse();
  for (let steps = 0; steps < MAX_PACKAGE_ENTRIES; steps++) {
    const next = pending.pop();
    if (next === undefined) return out;
    if (next.isDirectory) pending.push(...entriesOf(dir, next.path).reverse());
    else out.push(next.path);
  }
  throw new Error(
    `packageFiles: ${dir} holds more than ${MAX_PACKAGE_ENTRIES} entries`
  );
}

function languageAndNativeViolations(
  pkgDir: string,
  manifest: Manifest,
  workspace: ReturnType<typeof workspaceManifests>
): readonly string[] {
  const tier = slashPath(pkgDir).split('/').at(-2) ?? '';
  const native = {
    dir: `${tier}/${slashPath(pkgDir).split('/').at(-1) ?? ''}`,
    files: manifest.language === 'typescript' ? [] : packageFiles(pkgDir),
    read: (path: string) => readFileSync(join(pkgDir, path), 'utf8'),
    packagesByDir: workspace.byDir,
  };
  return [
    ...languageViolations(manifest, { tier, workspace: workspace.byName }),
    ...nativeGraphViolations(manifest, native),
    ...nativeSourceViolations(manifest, native),
  ];
}

export function packageBoundaryViolations(
  pkgDir: string,
  modules: readonly { readonly path: string; readonly text: string }[]
): readonly string[] {
  const dir = slashPath(pkgDir).split('/').slice(-2).join('/');
  const tier = dir.split('/')[0] ?? '';
  const manifests = workspaceManifests(pkgDir);
  const workspace = manifests.byName;
  const manifest = workspace.get(`@${dir}`);
  if (!manifest) return [`missing workspace package for ${dir}`];
  const src = modules.filter((file) => file.path.startsWith('src/'));
  const production = src.filter(
    (file) => !/\.test\.[cm]?[jt]sx?$/.test(file.path)
  );
  const legacyPath = join(pkgDir, 'legacy-private-imports.txt');
  const legacy = existsSync(legacyPath)
    ? readFileSync(legacyPath, 'utf8').split(/\r?\n/).filter(Boolean)
    : [];
  return [
    ...privatePackageImports({ dir, files: modules, workspace, legacy }),
    ...categoryViolations(manifest, {
      tier,
      neutral: new Set(
        [...workspace]
          .filter(([, other]) => other.language === 'neutral')
          .map(([name]) => name)
      ),
      sources: production,
    }),
    ...languageAndNativeViolations(pkgDir, manifest, manifests),
    ...gameViolations(manifest, workspace),
    ...gameDomainViolations(manifest, { sources: production }),
    ...gamePluginViolations(manifest, workspace),
    ...gameApiViolations(manifest, {
      workspace,
      modules: new Set(
        src.map(({ path }) => path.slice(4).replace(/\.[cm]?[jt]sx?$/, ''))
      ),
      sources: modules.filter(({ path }) =>
        /^(src|tests|scripts)\//.test(path)
      ),
    }),
    ...(tier === 'libs'
      ? gameIdentityViolations(manifest, {
          gameIds: new Set(
            [...workspace.values()].flatMap((other) =>
              other.game === undefined ? [] : [other.game]
            )
          ),
          sources: modules.filter(({ path }) => /^(src|tests)\//.test(path)),
        })
      : []),
  ];
}
