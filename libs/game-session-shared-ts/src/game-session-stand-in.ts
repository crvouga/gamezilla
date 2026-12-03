import type { GameCommandContext } from '@libs/spaces-shared-ts/game';
import {
  CancelScheduleEffect,
  ROOM_SCHEDULER_IDENTITY,
  ScheduleEffect,
} from '@pkgs/room-root-shared-ts/builtin';
import type {
  HandleResult,
  RoomEffect,
  RoomState,
} from '@pkgs/room-root-shared-ts/types';
import type { TurnGames } from '@pkgs/turn-game-shared-ts/game-rules';
import {
  GameSessionAbsenceAttr,
  gameSessionAwaySince,
} from './game-session-absence';
import {
  GameSessionsChanged,
  StandInGameSession,
} from './game-session-commands';
import { GAME_SESSION_AWAY_CLAIM_MS } from './game-session-refusal';
import { changedGameSessions, refuseGameSession } from './game-session-result';
import type { GameSession, GameSessionSide } from './game-session-state';
import { GameSessionsAttr } from './game-session-state';

const STAND_IN_SCHEDULE = 'chess-custom:stand-in';
export const GAME_SESSION_STAND_IN_MS = GAME_SESSION_AWAY_CLAIM_MS;

function playedByPersonHere(
  state: RoomState,
  game: GameSession,
  side: GameSessionSide
): boolean {
  return (
    game[side].kind === 'person' &&
    !game.standIns.includes(side) &&
    gameSessionAwaySince(state, game[side].person) === null
  );
}

function awayDeadlines(
  state: RoomState,
  game: GameSession,
  rules: TurnGames
): readonly { readonly side: GameSessionSide; readonly at: number }[] {
  if (game.status !== 'active' || game.sides.length <= 2) return [];
  if (!rules.offers(rules.forPosition(game.fen).id, 'vs-bot')) return [];
  if (GameSessionAbsenceAttr.from(state).pausedAt !== null) return [];
  return game.sides.flatMap((side) => {
    if (game[side].kind !== 'person' || game.standIns.includes(side)) return [];
    const since = gameSessionAwaySince(state, game[side].person);
    if (since === null) return [];
    const heldUp = game.sides.some(
      (other) => other !== side && playedByPersonHere(state, game, other)
    );
    return heldUp ? [{ side, at: since + GAME_SESSION_STAND_IN_MS }] : [];
  });
}

export function gameSessionStandInEffects(
  state: RoomState,
  game: GameSession | null,
  rules: TurnGames
): readonly RoomEffect[] {
  const deadlines = game === null ? [] : awayDeadlines(state, game, rules);
  if (game === null || deadlines.length === 0)
    return [CancelScheduleEffect({ id: STAND_IN_SCHEDULE })];
  return [
    ScheduleEffect({
      id: STAND_IN_SCHEDULE,
      at: Math.min(...deadlines.map((deadline) => deadline.at)),
      payload: StandInGameSession({ gameId: game.id }),
    }),
  ];
}

export function withStandInEffects(
  state: RoomState,
  result: HandleResult,
  rules: TurnGames
): HandleResult {
  if (!result.ok) return result;
  const changed = result.events.findLast((event) =>
    GameSessionsChanged.is(event)
  );
  if (changed === undefined || !GameSessionsChanged.is(changed)) return result;
  const game = changed.payload.games.current;
  return {
    ...result,
    effects: [
      ...(result.effects ?? []),
      ...gameSessionStandInEffects(state, game, rules),
    ],
  };
}

export function handleGameSessionStandIn(
  state: RoomState,
  ctx: GameCommandContext,
  wake: { readonly gameId: string },
  rules: TurnGames
): HandleResult {
  if (ctx.identity !== ROOM_SCHEDULER_IDENTITY)
    return refuseGameSession('only the game may bring in a stand-in');
  const games = GameSessionsAttr.from(state);
  const game = games.current;
  if (game === null || game.id !== wake.gameId)
    return changedGameSessions(games, ctx, rules);
  const due = awayDeadlines(state, game, rules)
    .filter((deadline) => deadline.at <= ctx.ts)
    .map((deadline) => deadline.side);
  if (due.length === 0) return changedGameSessions(games, ctx, rules);
  const next: GameSession = {
    ...game,
    standIns: game.sides.filter(
      (side) => due.includes(side) || game.standIns.includes(side)
    ),
  };
  return changedGameSessions({ ...games, current: next }, ctx, rules);
}
