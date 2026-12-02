// @io-wall-ok filesystem

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { isBuiltin } from 'node:module';
import { join, posix } from 'node:path';
import { slashPath } from '@pkgs/os-shared-ts/slash-path';
import ts from 'typescript';
import {
  languageViolations,
  nativeGraphViolations,
  nativeSourceViolations,
} from './language-boundaries';
import { walkAst } from './p10-walk';
import { CATEGORIES, type Category, categoryOfName } from './package-names';
import {
  privatePackageImports,
  type WorkspaceExports,
} from './private-package-imports';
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
  /^(node:|bun$|bun:sqlite|pg$|better-sqlite3|hono|@hono\/|stripe$|@aws-sdk\/|embedded-postgres|ffmpeg-static|sharp$|onnxruntime-node|cloudflare:)/;

const PLATFORM = ['auth', 'app-config', 'permissions', 'test-ids'] as const;

const SUBS = [
  'billing',
  'chess',
  'friends',
  'games',
  'notifications',
  'profile',
  'search',
  'spaces',
  'user-search',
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

type Manifest = WorkspaceExports & {
  readonly name?: string | undefined;
  readonly category?: string | undefined;
  readonly language?: string | undefined;
  readonly platforms?: unknown;
  readonly game?: string | undefined;
  readonly gameRegistry?: boolean | undefined;
  readonly gamePlugins?: boolean | undefined;
  readonly gameApi?: readonly string[] | undefined;
  readonly dependencies?: Record<string, string> | undefined;
  readonly devDependencies?: Record<string, string> | undefined;
};

const MAX_PACKAGE_ENTRIES = 1_000_000;

function optionalString(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

function optionalBoolean(value: unknown): boolean | undefined {
  return typeof value === 'boolean' ? value : undefined;
}

function stringListOf(value: unknown): readonly string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const strings = value.filter(
    (item): item is string => typeof item === 'string'
  );
  return strings.length === value.length ? strings : undefined;
}

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function stringMapOf(value: unknown): Record<string, string> | undefined {
  if (!isRecord(value)) return undefined;
  const entries = Object.entries(value).filter(
    (entry): entry is [string, string] => typeof entry[1] === 'string'
  );
  return entries.length === Object.keys(value).length
    ? Object.fromEntries(entries)
    : undefined;
}

type ExportsField = NonNullable<WorkspaceExports['exports']>;

function isExportsShape(value: unknown): value is ExportsField {
  return typeof value === 'string' || Array.isArray(value) || isRecord(value);
}

function exportsOf(value: unknown): WorkspaceExports['exports'] {
  if (value === null) return null;
  return isExportsShape(value) ? value : undefined;
}

function manifestOf(value: Record<string, unknown>): Manifest {
  const pathConditions = exportsOf(value['exports']);
  return {
    name: optionalString(value['name']),
    category: optionalString(value['category']),
    language: optionalString(value['language']),
    platforms: value['platforms'],
    game: optionalString(value['game']),
    gameRegistry: optionalBoolean(value['gameRegistry']),
    gamePlugins: optionalBoolean(value['gamePlugins']),
    gameApi: stringListOf(value['gameApi']),
    dependencies: stringMapOf(value['dependencies']),
    devDependencies: stringMapOf(value['devDependencies']),
    ...(pathConditions === undefined ? {} : { exports: pathConditions }),
  };
}

function readManifest(file: string): Manifest | undefined {
  const parsed: unknown = JSON.parse(readFileSync(file, 'utf8'));
  return isRecord(parsed) ? manifestOf(parsed) : undefined;
}

function isCategory(value: string | undefined): value is Category {
  return CATEGORIES.some((category) => category === value);
}

function categoryOf(manifest: Manifest): Category | undefined {
  const declared = manifest.category;
  return isCategory(declared) ? declared : undefined;
}

function compact(lines: readonly (string | undefined)[]): string[] {
  return lines.filter((line): line is string => line !== undefined);
}

type ImportContext = {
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

function platformLoadViolation(
  reference: SourceImport,
  context: ImportContext
): string | undefined {
  const spec = reference.specifier;
  if (context.category !== 'isomorphic' || reference.typeOnly) return undefined;
  const loadsPlatformModule =
    (!spec.includes(':') && isBuiltin(spec)) ||
    CLIENT_ONLY.test(spec) ||
    SERVER_ONLY.test(spec);
  return loadsPlatformModule
    ? `${context.path} loads ${spec}, which does not run everywhere`
    : undefined;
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

type ModuleFile = { readonly path: string; readonly text: string };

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
            path: file.path,
            category,
            rule: context.rule,
          }),
        ])
      ),
    ]),
  ];
}

function gameNamingViolations(
  name: string,
  manifest: Manifest,
  games: ReadonlySet<string>
): string[] {
  return [...games]
    .filter(
      (game) =>
        (name.startsWith(`@libs/${game}-`) ||
          name.startsWith(`@pkgs/${game}-`)) &&
        manifest.game !== game
    )
    .map(
      (game) =>
        `${name} is named for the game ${game}; declare "game": "${game}"`
    );
}

function gameRegistryGameViolation(
  name: string,
  manifest: Manifest
): string | undefined {
  if (manifest.game === undefined || manifest.gameRegistry !== true)
    return undefined;
  return `${name} is a game of ${manifest.game} and a game registry: a game never composes the others`;
}

function registryDependencyViolation(
  dep: string,
  manifest: Manifest,
  isRegistry: boolean
): string | undefined {
  if (!isRegistry) return undefined;
  if (manifest.game !== undefined)
    return `game ${manifest.game} depends on ${dep}, a game registry: through it the game would know every other game; take its own rules from its own packages`;
  return manifest.gameRegistry === true
    ? undefined
    : `${dep} composes every game: a package depending on it composes games too; declare "gameRegistry": true, or receive the games through ports`;
}

function gameDependencyViolation(
  dep: string,
  manifest: Manifest,
  game: string | undefined
): string | undefined {
  if (game === undefined || game === manifest.game) return undefined;
  if (manifest.game !== undefined)
    return `game ${manifest.game} depends on ${dep} of game ${game}: games never know each other; a game registry composes them`;
  return manifest.gameRegistry === true
    ? undefined
    : `${dep} implements the game ${game}: only a game registry ("gameRegistry": true) composes concrete games; receive the game through the registry's ports`;
}

function dependencyGameViolations(
  dep: string,
  manifest: Manifest,
  workspace: ReadonlyMap<string, Manifest>
): string[] {
  const target = workspace.get(dep);
  return compact([
    registryDependencyViolation(dep, manifest, target?.gameRegistry === true),
    gameDependencyViolation(dep, manifest, target?.game),
  ]);
}

export function gameViolations(
  manifest: Manifest,
  workspace: ReadonlyMap<string, Manifest>
): readonly string[] {
  const name = manifest.name ?? '';
  const games = new Set(
    [...workspace.values()].flatMap((other) =>
      other.game === undefined ? [] : [other.game]
    )
  );
  const declared = [
    ...Object.keys(manifest.dependencies ?? {}),
    ...Object.keys(manifest.devDependencies ?? {}),
  ];
  return [
    ...gameNamingViolations(name, manifest, games),
    ...compact([gameRegistryGameViolation(name, manifest)]),
    ...declared.flatMap((dep) =>
      dependencyGameViolations(dep, manifest, workspace)
    ),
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

const DURABLE_NAME = '@durable-name';

export function gameIdentityViolations(
  manifest: Manifest,
  options: {
    readonly gameIds: ReadonlySet<string>;
    readonly sources: readonly ModuleFile[];
  }
): readonly string[] {
  if (manifest.game !== undefined || manifest.gameRegistry === true) return [];
  const out: string[] = [];
  for (const file of options.sources) {
    const lines = file.text.split('\n');
    for (const literal of stringLiterals(file.text)) {
      if (!options.gameIds.has(literal.text)) continue;
      if (lines[literal.line]?.includes(DURABLE_NAME)) continue;
      out.push(
        `${file.path}:${String(literal.line + 1)} spells the game '${literal.text}': platform code receives games through the registry's ports and never names one`
      );
    }
  }
  return out;
}

function stringLiterals(
  text: string
): readonly { readonly text: string; readonly line: number }[] {
  const file = ts.createSourceFile(
    'source.tsx',
    text,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX
  );
  const out: { text: string; line: number }[] = [];
  walkAst(file, {
    enter: (node) => {
      if (ts.isStringLiteralLike(node))
        out.push({
          text: node.text,
          line: file.getLineAndCharacterOfPosition(node.getStart(file)).line,
        });
    },
    exit: () => undefined,
  });
  return out;
}

const DOMAIN_MODULES: readonly (readonly [RegExp, string])[] = [
  [/^@pkgs\/sync-engine-shared-ts\/define-mutation$/, 'a mutation'],
  [/^@pkgs\/sync-engine-shared-ts\/define-query$/, 'a query'],
  [/^@pkgs\/sync-engine-shared-ts\/topic-map$/, 'a topic map'],
  [/^@pkgs\/db-schema-root-shared-ts\/define-(table|schema)$/, 'a table'],
  [/^@libs\/sub-shared-ts(\/|$)/, 'a sub'],
  [/^@pkgs\/outbox-shared-ts\/define-consumer$/, 'an outbox consumer'],
  [/^(hono|@hono\/[^/]+)(\/|$)/, 'an HTTP route'],
  [
    /^@pkgs\/sync-engine-client-ts\/(mutation-client-context|create-mutation-client)$/,
    'a client write path',
  ],
  [
    /^@pkgs\/sync-engine-client-ts\/(create-query|sql-watch)$/,
    'a client read path',
  ],
];

export function gameDomainViolations(
  manifest: Manifest,
  options: {
    readonly sources: readonly ModuleFile[];
  }
): readonly string[] {
  if (manifest.game === undefined) return [];
  const out: string[] = [];
  for (const file of options.sources)
    for (const { specifier } of sourceImports(file.text, file.path)) {
      const creates = DOMAIN_MODULES.find(([module]) =>
        module.test(specifier)
      )?.[1];
      if (creates === undefined) continue;
      out.push(
        `${file.path}: imports ${specifier}, which creates ${creates}: a game owns no domain. Games supply contracts (defineGame, defineGameClient, capabilities); the domain belongs in the framework packages (game-session, game-matchmaking, game-puzzle), parameterized by the game`
      );
    }
  return out;
}

function pluginListViolation(
  name: string,
  manifest: Manifest
): string | undefined {
  if (manifest.gamePlugins !== true || manifest.gameRegistry === true)
    return undefined;
  return `${name} is a game plugin list: declare "gameRegistry": true, since it composes games`;
}

function pluginDependencyViolations(
  name: string,
  manifest: Manifest,
  workspace: ReadonlyMap<string, Manifest>
): string[] {
  if (
    !name.startsWith('@libs/') ||
    manifest.game !== undefined ||
    manifest.category === 'harness' ||
    manifest.gamePlugins === true
  )
    return [];
  return Object.keys(manifest.dependencies ?? {}).flatMap((dep) => {
    const game = workspace.get(dep)?.game;
    return game === undefined
      ? []
      : [
          `${name} depends on ${dep} of game ${game}: only a plugin list ("gamePlugins": true) names games; composition roots reach games through GAME_DEFINITIONS / GAME_CLIENT_DEFINITIONS, never by importing one game`,
        ];
  });
}

export function gamePluginViolations(
  manifest: Manifest,
  workspace: ReadonlyMap<string, Manifest>
): readonly string[] {
  const name = manifest.name ?? '';
  return [
    ...compact([pluginListViolation(name, manifest)]),
    ...pluginDependencyViolations(name, manifest, workspace),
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
