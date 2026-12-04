import {
  CancelScheduleEffect,
  ScheduleEffect,
} from '@pkgs/room-root-shared-ts/builtin';
import type { RoomEffect } from '@pkgs/room-root-shared-ts/types';
import type { TurnGames } from '@pkgs/turn-game-shared-ts/game-rules';
import {
  EndGameSessionOnTime,
  EndLocalGameSessionOnTime,
  PlayGameSessionBot,
} from './game-session-commands';
import { soloGameSession } from './game-session-local';
import type { GameSession } from './game-session-state';
import {
  gameSessionBotPlays,
  gameSessionCommitting,
} from './game-session-state';

const BOT_SCHEDULE = 'chess-custom:bot';
const CLOCK_SCHEDULE = 'chess-custom:clock';
export const GAME_SESSION_BOT_DELAY_MS = 1000;

export function gameSessionEffects(
  game: GameSession | null,
  rules: TurnGames
): readonly RoomEffect[] {
  return schedules(game, rules, false);
}

export function localGameSessionEffects(
  game: GameSession | null,
  rules: TurnGames
): readonly RoomEffect[] {
  return schedules(game, rules, true);
}

function botToDecide(game: GameSession): GameSession['turn'] | null {
  if (game.awaiting.length > 0)
    return (
      game.awaiting.find((side) => gameSessionBotPlays(game, side)) ?? null
    );
  return gameSessionBotPlays(game, game.turn) ? game.turn : null;
}

function wakeOf(game: GameSession) {
  return { gameId: game.id, ply: game.moves.length, side: game.turn };
}

function clockEffects(
  game: GameSession,
  startedAt: number,
  local: boolean,
  solo: boolean
): RoomEffect[] {
  const clockRuns =
    game.minutes > 0 && solo === local && !gameSessionCommitting(game);
  if (!clockRuns) return [];
  const wake = wakeOf(game);
  const at = startedAt + game.remaining[game.turn];
  return [
    ScheduleEffect({
      id: CLOCK_SCHEDULE,
      at,
      payload: local
        ? EndLocalGameSessionOnTime({ ...wake, at })
        : EndGameSessionOnTime(wake),
    }),
  ];
}

function schedules(
  game: GameSession | null,
  rules: TurnGames,
  local: boolean
): readonly RoomEffect[] {
  const effects: RoomEffect[] = [
    CancelScheduleEffect({ id: BOT_SCHEDULE }),
    CancelScheduleEffect({ id: CLOCK_SCHEDULE }),
  ];
  if (game?.status !== 'active' || game.turnStartedAt === null) return effects;
  if (rules.turnsForPosition(game.fen) === undefined) return effects;
  const solo = soloGameSession(game, rules);
  effects.push(...clockEffects(game, game.turnStartedAt, local, solo));
  const bot = botToDecide(game);
  if ((local || !solo) && bot !== null)
    effects.push(
      ScheduleEffect({
        id: BOT_SCHEDULE,
        at: game.turnStartedAt + GAME_SESSION_BOT_DELAY_MS,
        payload: PlayGameSessionBot({ ...wakeOf(game), side: bot }),
      })
    );
  return effects;
}
