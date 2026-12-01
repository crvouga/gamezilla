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
  readonly name?: string;
  readonly category?: string;
  readonly language?: string;
  readonly platforms?: unknown;
  readonly game?: string;
  readonly gameRegistry?: boolean;
  readonly gamePlugins?: boolean;
  readonly gameApi?: readonly string[];
  readonly dependencies?: Record<string, string>;
  readonly devDependencies?: Record<string, string>;
};

function sourceImportViolation(
  reference: SourceImport,
  context: { path: string; category: Category; rule: Rule | undefined }
): string | undefined {
  const { path, category, rule } = context;
  const spec = reference.specifier;
  if (spec.startsWith('.') && isProductionSource(path)) {
    const target = posix.join(posix.dirname(path), spec);
    if (target === '..' || target.startsWith('../'))
      return `${path}: ${spec} leaves the package; import through the owning package's exports`;
  }
  const dep = /^(@(?:apps|libs|pkgs)\/[^/]+)/.exec(spec)?.[1];
  const depCategory = dep === undefined ? undefined : categoryOfName(dep);
  if (dep && rule?.forbidden.has(familyOf(dep) ?? ''))
    return `${path} imports ${dep}: ${rule.why}`;
  const rpcType =
    reference.typeOnly && category === 'client' && depCategory === 'server';
  if (depCategory && !ALLOWED[category].includes(depCategory) && !rpcType)
    return `${path}: ${category} source imports ${depCategory} ${dep}`;
  if (
    category === 'isomorphic' &&
    !reference.typeOnly &&
    ((!spec.includes(':') && isBuiltin(spec)) ||
      CLIENT_ONLY.test(spec) ||
      SERVER_ONLY.test(spec))
  )
    return `${path} loads ${spec}, which does not run everywhere`;
  return undefined;
}

export function categoryViolations(
  manifest: Manifest,
  options: {
    readonly tier: string;
    readonly sources: readonly {
      readonly path: string;
      readonly text: string;
    }[];
    readonly neutral?: ReadonlySet<string>;
  }
): readonly string[] {
  const out: string[] = [];
  const category = manifest.category as Category | undefined;
  if (category === undefined || !CATEGORIES.includes(category)) {
    return [
      `package.json declares no category (one of ${CATEGORIES.join(', ')})`,
    ];
  }
  const rule = RULES.get(familyOf(manifest.name ?? '') ?? '');
  for (const field of ['dependencies', 'devDependencies'] as const) {
    for (const [dep, version] of Object.entries(manifest[field] ?? {})) {
      if (rule?.forbidden.has(familyOf(dep) ?? ''))
        out.push(`package.json declares ${dep}: ${rule.why}`);
      if (!version.startsWith('workspace:')) continue;
      if (!/^@(apps|libs|pkgs)\//.test(dep)) continue;
      const depCategory = categoryOfName(dep);
      if (depCategory === undefined && options.neutral?.has(dep)) continue;
      if (depCategory === undefined) {
        out.push(`${field} names ${dep}, whose name spells no category`);
        continue;
      }
      if (depCategory === 'harness' && category !== 'harness') {
        out.push(
          `${field} names harness ${dep}: only a harness depends on a harness`
        );
        continue;
      }
      if (
        field === 'dependencies' &&
        !ALLOWED[category].includes(depCategory)
      ) {
        out.push(`${category} package depends on ${depCategory} ${dep}`);
      }
    }
  }
  const componentSlices = new Set(
    options.sources
      .filter((file) => /^src\/[^/]+\/index\.tsx$/.test(file.path))
      .map((file) => file.path.split('/')[1])
  );
  for (const file of options.sources) {
    const componentSlice =
      category === 'client' &&
      options.tier === 'pkgs' &&
      /^src\/[^/]+\/[^/]+$/.test(file.path) &&
      componentSlices.has(file.path.split('/')[1]);
    if (
      file.path.startsWith('src/') &&
      file.path.slice(4).includes('/') &&
      !componentSlice
    )
      out.push(
        `${file.path}: src must be flat; split a vertical slice into its own package`
      );
    for (const reference of sourceImports(file.text, file.path)) {
      const violation = sourceImportViolation(reference, {
        path: file.path,
        category,
        rule,
      });
      if (violation) out.push(violation);
    }
  }
  return out;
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
  const out: string[] = [];
  for (const game of games)
    if (
      (name.startsWith(`@libs/${game}-`) ||
        name.startsWith(`@pkgs/${game}-`)) &&
      manifest.game !== game
    )
      out.push(
        `${name} is named for the game ${game}; declare "game": "${game}"`
      );
  const declared = [
    ...Object.keys(manifest.dependencies ?? {}),
    ...Object.keys(manifest.devDependencies ?? {}),
  ];
  if (manifest.game !== undefined && manifest.gameRegistry === true)
    out.push(
      `${name} is a game of ${manifest.game} and a game registry: a game never composes the others`
    );
  for (const dep of declared) {
    if (workspace.get(dep)?.gameRegistry === true) {
      if (manifest.game !== undefined)
        out.push(
          `game ${manifest.game} depends on ${dep}, a game registry: through it the game would know every other game; take its own rules from its own packages`
        );
      else if (manifest.gameRegistry !== true)
        out.push(
          `${dep} composes every game: a package depending on it composes games too; declare "gameRegistry": true, or receive the games through ports`
        );
    }
    const game = workspace.get(dep)?.game;
    if (game === undefined || game === manifest.game) continue;
    if (manifest.game !== undefined)
      out.push(
        `game ${manifest.game} depends on ${dep} of game ${game}: games never know each other; a game registry composes them`
      );
    else if (manifest.gameRegistry !== true)
      out.push(
        `${dep} implements the game ${game}: only a game registry ("gameRegistry": true) composes concrete games; receive the game through the registry's ports`
      );
  }
  return out;
}

export function gameApiViolations(
  manifest: Manifest,
  options: {
    readonly workspace: ReadonlyMap<string, Manifest>;
    readonly modules: ReadonlySet<string>;
    readonly sources: readonly {
      readonly path: string;
      readonly text: string;
    }[];
  }
): readonly string[] {
  const name = manifest.name ?? '';
  const out: string[] = [];
  if (manifest.gameApi !== undefined) {
    if (manifest.gameRegistry === true && manifest.gameApi.length > 0)
      out.push(
        `${name} offers a game API and composes concrete games: framework contracts must receive games through ports, never a registry`
      );
    if (manifest.game !== undefined)
      out.push(
        `${name} is a game of ${manifest.game} and declares a game API: only framework packages offer one`
      );
    for (const module of manifest.gameApi)
      if (!options.modules.has(module))
        out.push(
          `gameApi lists "${module}", which ${name} does not have (src/${module}.ts): list only modules a game may import`
        );
  }
  if (manifest.game === undefined) return out;
  for (const file of options.sources)
    for (const reference of sourceImports(file.text, file.path)) {
      const match = /^(@(?:libs|pkgs)\/[^/]+)\/(.+)$/.exec(reference.specifier);
      if (match === null) continue;
      const [, dependency = '', module = ''] = match;
      const api = options.workspace.get(dependency)?.gameApi;
      if (api === undefined || api.includes(module)) continue;
      out.push(
        `${file.path}: imports ${reference.specifier}, which is ${dependency}'s own implementation, not its game API (${api.length === 0 ? 'it offers games none' : api.join(', ')}). A game depends on what the framework promises: use a public module, add a focused read, action or fixture helper to one, or move a test of the framework's own behaviour into the framework`
      );
    }
  return out;
}

const DURABLE_NAME = '@durable-name';

export function gameIdentityViolations(
  manifest: Manifest,
  options: {
    readonly gameIds: ReadonlySet<string>;
    readonly sources: readonly {
      readonly path: string;
      readonly text: string;
    }[];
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
  const visit = (node: ts.Node): void => {
    if (ts.isStringLiteralLike(node))
      out.push({
        text: node.text,
        line: file.getLineAndCharacterOfPosition(node.getStart(file)).line,
      });
    ts.forEachChild(node, visit);
  };
  visit(file);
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
    readonly sources: readonly {
      readonly path: string;
      readonly text: string;
    }[];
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

export function gamePluginViolations(
  manifest: Manifest,
  workspace: ReadonlyMap<string, Manifest>
): readonly string[] {
  const name = manifest.name ?? '';
  const out: string[] = [];
  if (manifest.gamePlugins === true && manifest.gameRegistry !== true)
    out.push(
      `${name} is a game plugin list: declare "gameRegistry": true, since it composes games`
    );
  if (
    !name.startsWith('@libs/') ||
    manifest.game !== undefined ||
    manifest.category === 'harness' ||
    manifest.gamePlugins === true
  )
    return out;
  for (const dep of Object.keys(manifest.dependencies ?? {})) {
    const game = workspace.get(dep)?.game;
    if (game === undefined) continue;
    out.push(
      `${name} depends on ${dep} of game ${game}: only a plugin list ("gamePlugins": true) names games; composition roots reach games through GAME_DEFINITIONS / GAME_CLIENT_DEFINITIONS, never by importing one game`
    );
  }
  return out;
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
      const other = JSON.parse(readFileSync(file, 'utf8')) as Manifest;
      if (other.name === undefined) continue;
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

function packageFiles(dir: string, prefix = ''): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(join(dir, prefix), { withFileTypes: true })) {
    if (NOT_OWNED.has(entry.name)) continue;
    const path = prefix === '' ? entry.name : `${prefix}/${entry.name}`;
    if (entry.isDirectory()) out.push(...packageFiles(dir, path));
    else out.push(path);
  }
  return out;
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
