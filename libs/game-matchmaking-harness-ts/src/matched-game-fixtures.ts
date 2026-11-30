import { defaultMatchChoice } from '@libs/game-matchmaking-shared-ts/match-choice';
import { scenarioAction } from '@libs/harness-ts/actor-ui';
import { signInWithGoogle } from '@libs/harness-ts/auth-actions';
import { createSpace } from '@libs/spaces-harness-ts/space-actions';
import sql from '@pkgs/sql-root-shared-ts/sql';
import {
  awaitGameMatch,
  givenOpponentSearch,
  pairGameOpponents,
  publishMultiplayerFixture,
} from './multiplayer-fixtures';
import { multiplayerFixture } from './multiplayer-fixtures-core';
import { openFindingAnOpponent } from './opponent-seeking';

export const pairGamePlayers = scenarioAction({
  name: 'pairGamePlayers',
  act: async (s, gameId: string, first: string, second: string) => {
    const matched = s.harness.composition.app.turnGames.capability(
      gameId,
      'matchmaking'
    );
    if (matched === undefined)
      throw new Error(`${gameId} offers no finding an opponent`);
    for (const person of [first, second]) {
      await Promise.resolve(signInWithGoogle.act(s, person));
      await Promise.resolve(createSpace.act(s, person));
      await Promise.resolve(openFindingAnOpponent.act(s, person, gameId));
      await Promise.resolve(
        givenOpponentSearch.act(s, person, defaultMatchChoice(matched))
      );
      await s.session.advanceTime(1);
    }
    await Promise.resolve(awaitGameMatch.act(s, first, second, true));
  },
});

export const givenMultiplayerPosition = scenarioAction({
  name: 'givenMultiplayerPosition',
  act: (
    s,
    actor: string,
    position: {
      readonly gameId: string;
      readonly fen: string;
      readonly clockMs?: number;
    }
  ) =>
    multiplayerFixture(s, actor, async (tx, env) => {
      const { gameId, fen, clockMs } = position;
      const nowMs = env.now().getTime();
      await tx.run(sql`UPDATE chess_multiplayer_games SET fen = ${fen}, pgn = ${''},
        turn = ${env.actorId}, revision = ${2}, clock_at_ms = ${nowMs},
        white_ms = COALESCE(${clockMs ?? null}, white_ms), black_ms = COALESCE(${clockMs ?? null}, black_ms),
        updated_at = ${env.now().toISOString()} WHERE id = ${gameId}`);
      return publishMultiplayerFixture(tx, gameId, env);
    }),
});

export const givenMultiplayerClock = scenarioAction({
  name: 'givenMultiplayerClock',
  act: (
    s,
    actor: string,
    clock: {
      readonly gameId: string;
      readonly side: 'white' | 'black';
      readonly ms: number;
    }
  ) =>
    multiplayerFixture(s, actor, async (tx, env) => {
      const { gameId, side, ms } = clock;
      const nowMs = env.now().getTime();
      await tx.run(
        side === 'white'
          ? sql`UPDATE chess_multiplayer_games SET white_ms = ${ms}, clock_at_ms = ${nowMs} WHERE id = ${gameId}`
          : sql`UPDATE chess_multiplayer_games SET black_ms = ${ms}, clock_at_ms = ${nowMs} WHERE id = ${gameId}`
      );
      return publishMultiplayerFixture(tx, gameId, env);
    }),
});

export const pairUpWaitingPeople = scenarioAction({
  name: 'pairUpWaitingPeople',
  act: (s, actor?: string) => pairGameOpponents.act(s, actor),
});
