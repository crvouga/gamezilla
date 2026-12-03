import { findOpponentMutation } from '@libs/game-matchmaking-shared-ts/find-opponent-mutation';
import type { HarnessGame } from '@libs/game-session-harness-ts/harness-game';
import { opponentSearchGuard } from '@libs/game-session-server-ts/opponent-search-guard';
import { dailyMatchedGameLimitApplicationLayer } from '@libs/permissions-harness-ts/application';
import { startedMatchedGameTimes } from '@libs/permissions-harness-ts/started-matched-games';
import { authorizeAppMutation } from '@libs/permissions-shared-ts/authorize-app-mutation';
import { DAILY_MATCHED_GAME_LIMIT_REASONS } from '@libs/permissions-shared-ts/reasons';
import {
  replayOperation,
  type ServerCase,
  serverEnforcementLayer,
} from '@libs/permissions-shared-ts/server';
import type { DecisionLayer } from '@pkgs/dmn-shared-ts/registry';
import { bindDecisions } from '@pkgs/dmn-shared-ts/registry';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { createTurnGames } from '@pkgs/turn-game-shared-ts/game-rules';
import { gamesHeldTo } from '../conformance-world';
import { limitProbeChoice } from './limit-probe-choice';
import {
  LIMIT_SPACE,
  limitRooms,
  MULTIPLAYER_LIMIT_TABLES,
  seedUnfinishedGames,
} from './unfinished-game-limit-world';

const GAMES = gamesHeldTo('specs/games/daily-matched-game-limit.dmn');

function otherGame(game: HarnessGame): HarnessGame {
  const other = GAMES[(GAMES.indexOf(game) + 1) % GAMES.length];
  if (other === undefined || other === game)
    throw new Error('The daily matched game limit needs two games');
  return other;
}

const NO_UNFINISHED = {
  'unfinished matched games': 0,
  'game sessions under way as a participant': 0,
};

function seedStartedGames(game: HarnessGame) {
  const space = seedUnfinishedGames(game);
  return async (c: ServerCase) => {
    await space({ ...c, input: { ...c.input, ...NO_UNFINISHED } });
    for (const [n, at] of startedMatchedGameTimes(c.input, c.nowMs).entries())
      await c.db.run(sql`INSERT INTO chess_multiplayer_games
        (id, match_id, white_id, black_id, fen, pgn, revision, turn, outcome, reason, created_at, updated_at, deleted_at)
        VALUES (${`started-${n}`}, ${`started-match-${n}`}, ${c.env.actorId}, ${`opponent-${n}`},
          ${game.shared.registration.rules.initial()}, ${''}, ${0}, ${''},
          ${'draw'}, ${'agreement'}, ${at}, ${at}, ${null})`);
  };
}

function serverEnforcementIn(game: HarnessGame): DecisionLayer {
  const searchGuard = opponentSearchGuard(limitRooms(game));
  const matchmaking = game.shared.registration.capabilities.matchmaking;
  if (matchmaking === undefined)
    throw new Error(`${game.label} offers no finding an opponent`);
  return serverEnforcementLayer({
    tables: MULTIPLAYER_LIMIT_TABLES,
    reasons: DAILY_MATCHED_GAME_LIMIT_REASONS,
    seed: seedStartedGames(otherGame(game)),
    guard: async (ctx) => {
      await authorizeAppMutation(ctx);
      await searchGuard(ctx);
    },
    operationFor: () => async (c) => {
      const replay = replayOperation(findOpponentMutation, () => ({
        requestId: 'next-matched-game',
        spaceId: LIMIT_SPACE,
        timeControl: limitProbeChoice(matchmaking),
      }));
      await replay({
        ...c,
        env: {
          ...c.env,
          turnGames: createTurnGames(GAMES.map((g) => g.shared.registration)),
        },
      });
    },
  });
}

bindDecisions({
  spec: 'daily-matched-game-limit',
  layers: {
    'application decision': dailyMatchedGameLimitApplicationLayer(),
    ...Object.fromEntries(
      GAMES.map((game) => [
        `server enforcement in ${game.label}`,
        serverEnforcementIn(game),
      ])
    ),
  },
});
