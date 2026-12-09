import { expect, test } from 'bun:test';
import type { HarnessGame } from '@libs/game-session-harness-ts/harness-game';
import { GameSessionsChanged } from '@libs/game-session-shared-ts/game-session-commands';
import { withGameSessions } from '@libs/game-session-shared-ts/game-session-definition';
import {
  BOT_GAME_SESSION_SIDE,
  type GameSession,
  GameSessionsAttr,
  newGameSession,
} from '@libs/game-session-shared-ts/game-session-state';
import { SpaceEnded } from '@libs/spaces-shared-ts/space-log-messages';
import {
  CancelScheduleEffect,
  ScheduleEffect,
} from '@pkgs/room-root-shared-ts/builtin';
import { createTurnGames } from '@pkgs/turn-game-shared-ts/game-rules';
import { forEveryGame } from '../game-suite';

type GameSessionsRules = ReturnType<typeof withGameSessions>;

function activeGameOf(game: HarnessGame): GameSession {
  return {
    ...newGameSession({
      id: 'friday-game',
      creator: 'alice',
      position: game.shared.registration.rules.initial(),
    }),
    status: 'active',
    black: { kind: 'person', person: 'bob' },
    ready: ['white', 'black'],
    startedAt: 0,
    turnStartedAt: 0,
  };
}

function stopSpace(
  session: GameSessionsRules,
  current: GameSession
): GameSession {
  const result = session.reactToSpaceEvent?.(
    GameSessionsAttr({ current, history: [] }),
    {
      identity: 'alice',
      ts: 10_000,
      commandId: 'space-ending',
      random: () => 0,
      authority: true,
    },
    SpaceEnded({})
  );
  if (result == null) return current;
  if (!result.ok) throw new Error(JSON.stringify(result.error));
  const changed = result.events.find(GameSessionsChanged.is);
  if (changed === undefined) throw new Error('game ending has no outcome');
  const ended = changed.payload.games.current;
  if (ended === null) throw new Error('game ending erased its history');
  return ended;
}

forEveryGame(
  import.meta.path,
  (game) => {
    const session = withGameSessions(
      game.shared,
      createTurnGames([game.shared.registration])
    );
    const active = activeGameOf(game);

    // regression: game-session-ended-space-unobservable
    test('stopping a space cancels its unfinished game without a winner', () => {
      const result = stopSpace(session, active);
      expect(result.status).toBe('cancelled');
      expect(result.outcome).toBe('cancelled');
      expect(result.endedAt).toBe(10_000);
    });

    // regression: game-session-ended-space-unobservable
    test('stopping a space preserves a completed result verbatim', () => {
      const completed: GameSession = {
        ...active,
        status: 'completed',
        outcome: 'white wins by resignation',
        endedAt: 5_000,
      };
      expect(stopSpace(session, completed)).toEqual(completed);
    });

    // regression: game-session-ended-space-unobservable
    test('ending a two-bot game cancels it and leaves no bot wake', () => {
      const result = stopSpace(session, {
        ...active,
        white: BOT_GAME_SESSION_SIDE,
        black: BOT_GAME_SESSION_SIDE,
      });
      expect(result.status).toBe('cancelled');
      expect(result.outcome).toBe('cancelled');
      const state = GameSessionsAttr({ current: result, history: [] });
      for (const effects of [
        session.recoverEffects(state),
        session.recoverLocalEffects?.(state) ?? [],
      ]) {
        expect(effects.some(ScheduleEffect.is)).toBe(false);
        expect(effects.some(CancelScheduleEffect.is)).toBe(true);
      }
    });
  },
  ['two seats']
);
