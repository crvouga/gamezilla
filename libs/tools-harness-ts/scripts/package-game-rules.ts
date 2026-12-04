import ts from 'typescript';
import { walkAst } from './p10-walk';
import { compact, type Manifest, type ModuleFile } from './package-manifest';
import { sourceImports } from './source-imports';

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
