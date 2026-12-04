import { describe, expect, test } from 'bun:test';
import { gameApiViolations } from './package-boundaries';
import {
  gameDomainViolations,
  gameIdentityViolations,
  gamePluginViolations,
  gameViolations,
} from './package-game-rules';

type NamedManifest = {
  readonly name: string;
  readonly game?: string;
  readonly gameRegistry?: boolean;
};

const isolationWorkspace = new Map([
  [
    '@libs/chess-rules-shared-ts',
    { name: '@libs/chess-rules-shared-ts', game: 'chess' },
  ],
  ['@libs/race-shared', { name: '@libs/race-shared', game: 'race' }],
  ['@libs/game-session-shared-ts', { name: '@libs/game-session-shared-ts' }],
  [
    '@libs/games-shared-ts',
    { name: '@libs/games-shared-ts', gameRegistry: true },
  ],
]);

describe('game isolation', () => {
  test('a game may use the shared platform and its own packages', () => {
    expect(
      gameViolations(
        {
          name: '@libs/race-client',
          game: 'race',
          dependencies: {
            '@libs/race-shared': 'workspace:*',
            '@libs/game-session-shared-ts': 'workspace:*',
          },
        },
        isolationWorkspace
      )
    ).toEqual([]);
  });
  test('a game never depends on another game', () => {
    expect(
      gameViolations(
        {
          name: '@libs/race-client',
          game: 'race',
          dependencies: { '@libs/chess-rules-shared-ts': 'workspace:*' },
        },
        isolationWorkspace
      )
    ).toHaveLength(1);
  });
});

describe('game registries', () => {
  test('only a game registry composes concrete games', () => {
    const platform = {
      name: '@libs/game-session-client-ts',
      devDependencies: { '@libs/race-shared': 'workspace:*' },
    };
    expect(gameViolations(platform, isolationWorkspace)).toHaveLength(1);
    expect(
      gameViolations({ ...platform, gameRegistry: true }, isolationWorkspace)
    ).toEqual([]);
  });
  test('depending on a registry composes every game, so only a registry may', () => {
    const catalog = {
      name: '@libs/game-catalog-shared-ts',
      dependencies: { '@libs/games-shared-ts': 'workspace:*' },
    };
    expect(gameViolations(catalog, isolationWorkspace)).toHaveLength(1);
    expect(
      gameViolations({ ...catalog, gameRegistry: true }, isolationWorkspace)
    ).toEqual([]);
  });
  test('a game never reaches its siblings through a registry', () => {
    expect(
      gameViolations(
        {
          name: '@libs/race-harness',
          game: 'race',
          devDependencies: { '@libs/games-shared-ts': 'workspace:*' },
        },
        isolationWorkspace
      )
    ).toHaveLength(1);
    expect(
      gameViolations(
        { name: '@libs/race-harness', game: 'race', gameRegistry: true },
        isolationWorkspace
      )
    ).toHaveLength(1);
  });
  test('a package named for a game declares it', () => {
    expect(
      gameViolations({ name: '@libs/race-harness' }, isolationWorkspace)
    ).toEqual([
      '@libs/race-harness is named for the game race; declare "game": "race"',
    ]);
  });
});

const apiWorkspace = new Map([
  [
    '@libs/game-session-shared-ts',
    {
      name: '@libs/game-session-shared-ts',
      gameApi: ['game-definition'],
    },
  ],
  [
    '@libs/game-session-server-ts',
    { name: '@libs/game-session-server-ts', gameApi: [] },
  ],
  ['@libs/race-shared', { name: '@libs/race-shared', game: 'race' }],
  ['@pkgs/sql-root-shared-ts', { name: '@pkgs/sql-root-shared-ts' }],
]);
const apiRace = { name: '@libs/race-harness', game: 'race' };
const apiImports = (text: string, manifest: object = apiRace) =>
  gameApiViolations(manifest, {
    workspace: apiWorkspace,
    modules: new Set(),
    sources: [{ path: 'tests/race.test.ts', text }],
  });

describe('the game API', () => {
  test('a game imports the framework through its public modules', () => {
    // regression: composed-game-api-fixture-keeps-old-name
    expect(
      apiImports(
        [
          "import { defineGame } from '@libs/game-session-shared-ts/game-definition';",
          "import { raceRules } from '@libs/race-shared/race-rules';",
          "import sql from '@pkgs/sql-root-shared-ts/sql';",
        ].join('\n')
      )
    ).toEqual([]);
  });

  test('a game never imports a framework internal, in source, tests or types', () => {
    for (const text of [
      "import { newGameSession } from '@libs/game-session-shared-ts/game-session-state';",
      "import type { GameSession } from '@libs/game-session-shared-ts/game-session-state';",
      "export { newGameSession } from '@libs/game-session-shared-ts/game-session-state';",
      "const state = await import('@libs/game-session-shared-ts/game-session-state');",
    ])
      expect(apiImports(text)).toEqual([
        "tests/race.test.ts: imports @libs/game-session-shared-ts/game-session-state, which is @libs/game-session-shared-ts's own implementation, not its game API (game-definition). A game depends on what the framework promises: use a public module, add a focused read, action or fixture helper to one, or move a test of the framework's own behaviour into the framework",
      ]);
  });
});

describe('the game API: framework packages', () => {
  test('a framework package offering games nothing refuses every import', () => {
    expect(
      apiImports(
        "import { createGameSessionServer } from '@libs/game-session-server-ts/sub-server';"
      )
    ).toEqual([
      "tests/race.test.ts: imports @libs/game-session-server-ts/sub-server, which is @libs/game-session-server-ts's own implementation, not its game API (it offers games none). A game depends on what the framework promises: use a public module, add a focused read, action or fixture helper to one, or move a test of the framework's own behaviour into the framework",
    ]);
  });

  test('the framework itself may use its own internals', () => {
    expect(
      apiImports(
        "import { newGameSession } from '@libs/game-session-shared-ts/game-session-state';",
        { name: '@libs/games-harness-ts', gameRegistry: true }
      )
    ).toEqual([]);
  });

  test('a framework package lists only modules it has and is never a game', () => {
    expect(
      gameApiViolations(
        { name: '@libs/game-menu-client-ts', gameApi: ['game-client', 'gone'] },
        {
          workspace: apiWorkspace,
          modules: new Set(['game-client']),
          sources: [],
        }
      )
    ).toEqual([
      'gameApi lists "gone", which @libs/game-menu-client-ts does not have (src/gone.ts): list only modules a game may import',
    ]);
    expect(
      gameApiViolations(
        { name: '@libs/race-shared', game: 'race', gameApi: [] },
        { workspace: apiWorkspace, modules: new Set(), sources: [] }
      )
    ).toEqual([
      '@libs/race-shared is a game of race and declares a game API: only framework packages offer one',
    ]);
  });
});

describe('game identity', () => {
  const gameIds = new Set(['chess', 'race']);
  const scan = (
    text: string,
    manifest: NamedManifest = { name: '@libs/game-session-shared-ts' }
  ) =>
    gameIdentityViolations(manifest, {
      gameIds,
      sources: [{ path: 'src/a.ts', text }],
    });
  test('platform code never spells a game id', () => {
    expect(scan("if (game.id === 'race') return null;")).toEqual([
      "src/a.ts:1 spells the game 'race': platform code receives games through the registry's ports and never names one",
    ]);
    expect(scan('const name = `chess`;')).toHaveLength(1);
  });
  test('comments, longer names and the marked durable name are allowed', () => {
    expect(
      scan(
        [
          "// a game such as 'chess'",
          "const table = 'chess_multiplayer_games';",
          "export const NAMESPACE = 'chess'; // @durable-name",
        ].join('\n')
      )
    ).toEqual([]);
  });
  test('a game and a registry may name games', () => {
    expect(
      scan("const id = 'chess';", {
        name: '@libs/chess-rules-shared-ts',
        game: 'chess',
      })
    ).toEqual([]);
    expect(
      scan("const id = 'race';", {
        name: '@libs/games-shared-ts',
        gameRegistry: true,
      })
    ).toEqual([]);
  });
});

const domainRace = { name: '@libs/race-shared', game: 'race' };
const scanDomain = (text: string, manifest: object = domainRace) =>
  gameDomainViolations(manifest, {
    sources: [{ path: 'src/race.ts', text }],
  });
describe('game domains', () => {
  test('a game supplies contracts and uses the framework', () => {
    expect(
      scanDomain(
        [
          "import { defineGame } from '@libs/game-session-shared-ts/game-definition';",
          "import { useSyncEngine } from '@pkgs/sync-engine-client-ts/sync-engine-context';",
          "import sql from '@pkgs/sql-root-shared-ts/sql';",
        ].join('\n')
      )
    ).toEqual([]);
  });
  test('a game never creates a domain, statically, dynamically or by type', () => {
    for (const text of [
      "import { defineMutation } from '@pkgs/sync-engine-shared-ts/define-mutation';",
      "import type { DefineMutation } from '@pkgs/sync-engine-shared-ts/define-mutation';",
      "const m = await import('@pkgs/sync-engine-shared-ts/define-mutation');",
    ])
      expect(scanDomain(text)).toEqual([
        'src/race.ts: imports @pkgs/sync-engine-shared-ts/define-mutation, which creates a mutation: a game owns no domain. Games supply contracts (defineGame, defineGameClient, capabilities); the domain belongs in the framework packages (game-session, game-matchmaking, game-puzzle), parameterized by the game',
      ]);
  });
  test('queries, topic maps, tables, subs, consumers, routes and writes are a domain', () => {
    for (const module of [
      '@pkgs/sync-engine-shared-ts/define-query',
      '@pkgs/sync-engine-shared-ts/topic-map',
      '@pkgs/db-schema-root-shared-ts/define-table',
      '@libs/sub-shared-ts/manifest',
      '@libs/sub-shared-ts/server',
      '@pkgs/outbox-shared-ts/define-consumer',
      'hono',
      'hono/body-limit',
      '@pkgs/sync-engine-client-ts/mutation-client-context',
    ])
      expect(scanDomain(`import x from '${module}';`)).toHaveLength(1);
  });
});

describe('game domain reads', () => {
  test('a game reads no domain of its own, while the engine hook stays open', () => {
    for (const module of [
      '@pkgs/sync-engine-client-ts/create-query',
      '@pkgs/sync-engine-client-ts/sql-watch',
    ])
      expect(scanDomain(`import { createQuery } from '${module}';`)).toEqual([
        `src/race.ts: imports ${module}, which creates a client read path: a game owns no domain. Games supply contracts (defineGame, defineGameClient, capabilities); the domain belongs in the framework packages (game-session, game-matchmaking, game-puzzle), parameterized by the game`,
      ]);
    expect(
      scanDomain(
        "import { useSyncEngine } from '@pkgs/sync-engine-client-ts/sync-engine-context';"
      )
    ).toEqual([]);
  });
  test('the framework creates the domain', () => {
    expect(
      scanDomain(
        "import { defineMutation } from '@pkgs/sync-engine-shared-ts/define-mutation';",
        { name: '@libs/game-session-shared-ts' }
      )
    ).toEqual([]);
  });
});

describe('game plugins', () => {
  const workspace = new Map([
    ['@libs/race-shared', { name: '@libs/race-shared', game: 'race' }],
    ['@libs/game-session-shared-ts', { name: '@libs/game-session-shared-ts' }],
  ]);
  const runtime = {
    name: '@libs/runtime-shared-ts',
    category: 'isomorphic',
    gameRegistry: true,
    dependencies: { '@libs/race-shared': 'workspace:*' },
  };
  test('a composition root never imports one game', () => {
    expect(gamePluginViolations(runtime, workspace)).toEqual([
      '@libs/runtime-shared-ts depends on @libs/race-shared of game race: only a plugin list ("gamePlugins": true) names games; composition roots reach games through GAME_DEFINITIONS / GAME_CLIENT_DEFINITIONS, never by importing one game',
    ]);
  });
  test('a plugin list, a game, a harness, an app and dev dependencies may name games', () => {
    for (const manifest of [
      { ...runtime, name: '@libs/games-shared-ts', gamePlugins: true },
      { ...runtime, name: '@libs/race-client', game: 'race' },
      { ...runtime, name: '@libs/race-harness-ts', category: 'harness' },
      { ...runtime, name: '@apps/product-client-ts' },
      {
        ...runtime,
        dependencies: { '@libs/game-session-shared-ts': 'workspace:*' },
        devDependencies: { '@libs/race-shared': 'workspace:*' },
      },
    ])
      expect(gamePluginViolations(manifest, workspace)).toEqual([]);
  });
  test('a plugin list is a game registry', () => {
    expect(
      gamePluginViolations(
        { name: '@libs/games-client-ts', gamePlugins: true },
        workspace
      )
    ).toEqual([
      '@libs/games-client-ts is a game plugin list: declare "gameRegistry": true, since it composes games',
    ]);
  });
});
