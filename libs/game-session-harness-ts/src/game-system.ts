import { ACCOUNT_PRIVACY_HARNESS_SLICE } from '@libs/account-privacy-harness-ts/account-privacy-harness-slice';
import { BILLING_HARNESS_SLICE } from '@libs/billing-harness-ts/billing-harness-slice';
import { FRIENDS_HARNESS_SLICE } from '@libs/friends-harness-ts/friends-harness-slice';
import { FRIENDS_BLOCK_RELATION } from '@libs/friends-shared-ts/block-relation';
import { createMultiplayerLinkClient } from '@libs/game-matchmaking-client-ts/multiplayer-link-client';
import { MATCHED_GAME_HARNESS_ACTIONS } from '@libs/game-matchmaking-harness-ts/matched-game-actions';
import {
  registerKnownDeals,
  registerKnownSetups,
} from '@libs/game-matchmaking-harness-ts/multiplayer-setups';
import { withOpponentSearchCleanup } from '@libs/game-matchmaking-harness-ts/opponent-search-cleanup';
import { OPPONENT_SEEKING_ACTIONS } from '@libs/game-matchmaking-harness-ts/opponent-seeking';
import { PUZZLE_CATALOGUE_SUB } from '@libs/game-puzzle-catalogue-shared-ts/catalogue-load-sub';
import { createPuzzleCatalogueClient } from '@libs/game-puzzle-client-ts/puzzle-catalogue-client';
import { createPuzzleLinkClient } from '@libs/game-puzzle-client-ts/puzzle-link-client';
import { catalogueLoadServers } from '@libs/game-puzzle-server-ts/catalogue-load-server';
import { GAME_PUZZLE_SERVER } from '@libs/game-puzzle-shared-ts/puzzle-sub-server';
import { seedStarterContent } from '@libs/game-puzzle-shared-ts/starter-content';
import { gamePuzzleSubs } from '@libs/game-puzzle-shared-ts/sub';
import { createGameSessionServer } from '@libs/game-session-server-ts/sub-server';
import { createGameSessionSub } from '@libs/game-session-sub-shared-ts/sub';
import { defineProductSystem } from '@libs/harness-ts/define-product-system';
import type { OpenHarnessOptions } from '@libs/harness-ts/mode';
import type { OpenHarness } from '@libs/harness-ts/open-harness';
import { openHarness } from '@libs/harness-ts/open-harness';
import type { HarnessSlice } from '@libs/harness-ts/slices';
import { composeHarnessSlices } from '@libs/harness-ts/slices';
import { NOTIFICATIONS_HARNESS_SLICE } from '@libs/notifications-harness-ts/notifications-harness-slice';
import {
  ADMINISTRATION_PATH,
  PUZZLE_CATALOGUE_PATH,
} from '@libs/observatory-shared-ts/observatory-routes';
import { PROFILE_HARNESS_SLICE } from '@libs/profile-harness-ts/profile-harness-slice';
import { SEARCH_HARNESS_SLICE } from '@libs/search-harness-ts/search-harness-slice';
import { spacesHarnessSlice } from '@libs/spaces-harness-ts/spaces-harness-slice';
import {
  createTurnGames,
  prepareTurnGames,
  type TurnGames,
} from '@pkgs/turn-game-shared-ts/game-rules';
import { GAME_SESSION_HARNESS_ACTIONS } from './game-session-actions';
import { gameSessionBotRoomNode } from './game-session-bots';
import type { HarnessGame } from './harness-game';
import { assertHarnessGame, isTurnHarnessGame } from './harness-game';
import { registerHarnessGames } from './harness-game-of';
import { seedKnownPuzzles } from './known-puzzle-catalogue';

const STARTER_SEEDED_AT = Date.UTC(2026, 0, 1);

export type GameSystemOptions = {
  readonly slices?: readonly HarnessSlice[];
  readonly knownPuzzles?: boolean;
  readonly beside?: readonly HarnessSlice[];
  readonly product?: Parameters<typeof defineProductSystem>[1];
};

function gameContentSlices(
  games: readonly HarnessGame[],
  options: GameSystemOptions
): readonly HarnessSlice[] {
  const replaced = new Map(
    (options.slices ?? []).map((slice) => [slice.name, slice])
  );
  return games.flatMap((game) => {
    if (game.slice === undefined) return [];
    const slice = replaced.get(game.slice.name) ?? game.slice;
    if (options.knownPuzzles !== true) return [slice];
    const { seedServer: _ownContent, ...withoutContent } = slice;
    return [withoutContent];
  });
}

function gameSessionSlice(
  turnGames: TurnGames,
  games: readonly HarnessGame[]
): HarnessSlice {
  return {
    name: 'game-session',
    sub: createGameSessionSub(turnGames.games),
    client: createMultiplayerLinkClient(turnGames),
    server: (deps) => createGameSessionServer(deps.rooms, turnGames),
    actions: [
      ...new Set([
        ...GAME_SESSION_HARNESS_ACTIONS,
        ...OPPONENT_SEEKING_ACTIONS,
        ...MATCHED_GAME_HARNESS_ACTIONS,
        ...games.flatMap((game) => game.actions ?? []),
      ]),
    ],
  };
}

type SeedClient = Parameters<NonNullable<HarnessSlice['seedServer']>>[0];

async function seedGamePuzzles(
  sqlClient: SeedClient,
  turnGames: TurnGames,
  games: readonly HarnessGame[],
  knownPuzzles: boolean
): Promise<void> {
  if (knownPuzzles)
    await seedKnownPuzzles(
      sqlClient,
      turnGames,
      games.filter(isTurnHarnessGame)
    );
  await prepareTurnGames(turnGames);
  await sqlClient.transaction((tx) =>
    seedStarterContent(
      tx,
      games.map((game) => game.shared),
      STARTER_SEEDED_AT
    )
  );
}

function gamePuzzleSlices(
  turnGames: TurnGames,
  games: readonly HarnessGame[],
  knownPuzzles: boolean
): readonly HarnessSlice[] {
  return gamePuzzleSubs(games.map((game) => game.shared)).map(
    (sub): HarnessSlice => ({
      name: 'game-puzzle',
      sub,
      client: createPuzzleLinkClient(turnGames),
      server: () => GAME_PUZZLE_SERVER,
      seedServer: (sqlClient) =>
        seedGamePuzzles(sqlClient, turnGames, games, knownPuzzles),
    })
  );
}

export function gameSystem(
  name: string,
  games: readonly HarnessGame[],
  options: GameSystemOptions = {}
) {
  for (const game of games) assertHarnessGame(game);
  const turnGames = createTurnGames(
    games.map((game) => game.shared.registration)
  );
  const spaces = spacesHarnessSlice({
    games: games.map((game) => game.shared),
    clients: games.map((game) => game.client),
    blocks: FRIENDS_BLOCK_RELATION,
  });
  if (spaces.roomNode === undefined)
    throw new Error('Games need the spaces room node');
  const composition = composeHarnessSlices(name, [
    ACCOUNT_PRIVACY_HARNESS_SLICE,
    PROFILE_HARNESS_SLICE,
    { ...spaces, roomNode: gameSessionBotRoomNode(spaces.roomNode) },
    FRIENDS_HARNESS_SLICE,
    NOTIFICATIONS_HARNESS_SLICE,
    SEARCH_HARNESS_SLICE,
    ...gameContentSlices(games, options),
    gameSessionSlice(turnGames, games),
    ...gamePuzzleSlices(turnGames, games, options.knownPuzzles === true),
    catalogueSlice(turnGames, games),
    BILLING_HARNESS_SLICE,
    ...(options.beside ?? []),
  ]);
  registerHarnessGames(composition, games);
  registerKnownSetups(
    composition,
    (position, side) =>
      games
        .filter(isTurnHarnessGame)
        .find((game) => game.shared.registration.rules.recognizes(position))
        ?.fixtures.setups?.[side]
  );
  registerKnownDeals(
    composition,
    (position) =>
      games
        .filter(isTurnHarnessGame)
        .find((game) => game.shared.turnGame.rules.recognizes(position))
        ?.fixtures.knownDeal?.hidden
  );
  return defineProductSystem(composition, options.product);
}

function catalogueSlice(
  turnGames: TurnGames,
  games: readonly HarnessGame[]
): HarnessSlice {
  const [server] = catalogueLoadServers(turnGames);
  return {
    name: 'puzzle-catalogue',
    sub: PUZZLE_CATALOGUE_SUB,
    client: createPuzzleCatalogueClient({
      path: PUZZLE_CATALOGUE_PATH,
      administration: ADMINISTRATION_PATH,
      turnGames,
      clients: games.map((game) => game.client),
    }),
    ...(server === undefined ? {} : { server: () => server }),
  };
}

export async function openGameHarness(
  system: ReturnType<typeof gameSystem>,
  options?: OpenHarnessOptions
): Promise<OpenHarness> {
  return withOpponentSearchCleanup(await openHarness(system, options));
}
