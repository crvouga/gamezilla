import { findOpponentMutation } from '@libs/game-matchmaking-shared-ts/find-opponent-mutation';
import type { HarnessGame } from '@libs/game-session-harness-ts/harness-game';
import { opponentSearchGuard } from '@libs/game-session-server-ts/opponent-search-guard';
import { useUnfinishedGamesDecision } from '@libs/permissions-client-ts/use-can';
import { clientGatingLayer } from '@libs/permissions-harness-ts/client';
import { authorizeAppMutation } from '@libs/permissions-shared-ts/authorize-app-mutation';
import {
  CASE_NOW_MS,
  countInput,
  factsOf,
} from '@libs/permissions-shared-ts/people';
import { LIMIT } from '@libs/permissions-shared-ts/permission-catalog';
import { DEFAULT_PERMISSION_POLICY } from '@libs/permissions-shared-ts/permission-policy';
import { tableAnswer } from '@libs/permissions-shared-ts/reasons';
import {
  replayOperation,
  serverEnforcementLayer,
} from '@libs/permissions-shared-ts/server';
import {
  decideUnfinishedGames,
  unfinishedGamesOffer,
} from '@libs/permissions-shared-ts/unfinished-games-permission';
import type { DecisionLayer } from '@pkgs/dmn-shared-ts/registry';
import { bindDecisions } from '@pkgs/dmn-shared-ts/registry';
import type { Decision } from '@pkgs/permissions-shared-ts/decision';
import { decideLimit } from '@pkgs/permissions-shared-ts/decision';
import { policyAt } from '@pkgs/permissions-shared-ts/policy';
import { resolveSubject } from '@pkgs/permissions-shared-ts/resolve';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { createQuery } from '@pkgs/sync-engine-client-ts/create-query';
import { createTurnGames } from '@pkgs/turn-game-shared-ts/game-rules';
import { gamesHeldTo } from '../conformance-world';
import { present } from '../present-value';
import { limitProbeChoice } from './limit-probe-choice';
import {
  GAME_SESSION_INPUT,
  LIMIT_SPACE,
  limitRooms,
  MULTIPLAYER_LIMIT_TABLES,
  seedUnfinishedGames,
  UNFINISHED_INPUT,
} from './unfinished-game-limit-world';

const GAMES = gamesHeldTo('specs/games/unfinished-game-limit.dmn');

const REASONS = {
  limit_reached: 'finish the current matched game',
  restricted: 'finish the current game session',
} as const;

function serverEnforcementIn(game: HarnessGame): DecisionLayer {
  const searchGuard = opponentSearchGuard(limitRooms(game));
  const matchmaking = game.shared.registration.capabilities.matchmaking;
  if (matchmaking === undefined)
    throw new Error(`${game.label} offers no finding an opponent`);
  return serverEnforcementLayer({
    tables: MULTIPLAYER_LIMIT_TABLES,
    reasons: REASONS,
    seed: seedUnfinishedGames(game),
    guard: async (ctx) => {
      await authorizeAppMutation(ctx);
      await searchGuard(ctx);
    },
    operationFor: () => async (c) => {
      const replay = replayOperation(findOpponentMutation, () => ({
        requestId: 'another-game',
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

function outputsOf(decision: Decision) {
  return {
    ...tableAnswer(decision, REASONS),
    offer: unfinishedGamesOffer(decision),
  };
}

bindDecisions({
  spec: 'unfinished-game-limit',
  layers: {
    'application decision': {
      observes: ['answer', 'reason', 'offer'],
      decide(input) {
        const policy = policyAt(DEFAULT_PERMISSION_POLICY, CASE_NOW_MS);
        return outputsOf(
          decideUnfinishedGames(
            decideLimit(
              policy,
              resolveSubject(policy, factsOf(input, CASE_NOW_MS), []),
              LIMIT.unfinishedMultiplayerGames,
              countInput(input, UNFINISHED_INPUT)
            ),
            countInput(input, GAME_SESSION_INPUT)
          )
        );
      },
    },
    ...Object.fromEntries(
      GAMES.map((game) => [
        `server enforcement in ${game.label}`,
        serverEnforcementIn(game),
      ])
    ),
    'client gating': clientGatingLayer({
      tables: MULTIPLAYER_LIMIT_TABLES,
      observes: ['answer', 'reason', 'offer'],
      seed: seedUnfinishedGames(present(GAMES[0], 'GAMES[0]')),
      probe: (input) => {
        const games = createQuery(
          () =>
            sql<{
              id: string;
            }>`SELECT id FROM chess_multiplayer_games WHERE outcome = ${'ongoing'} AND deleted_at IS NULL`
        );
        const decision = useUnfinishedGamesDecision(() => ({
          multiplayer: games.rows().length,
          gameSessions: countInput(input, GAME_SESSION_INPUT),
        }));
        return () => outputsOf(decision());
      },
    }),
  },
});
