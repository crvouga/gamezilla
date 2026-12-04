import type { GameCommandContext } from '@libs/spaces-shared-ts/game';
import { SpaceEnded } from '@libs/spaces-shared-ts/space-log-messages';
import {
  SpaceAwayChanged,
  SpaceMembersRoomAttr,
  SpaceSeatLeft,
  spaceSeatMemberIds,
} from '@libs/spaces-shared-ts/space-members-messages';
import type { Message } from '@pkgs/message-shared-ts/message';
import type { HandleResult, RoomState } from '@pkgs/room-root-shared-ts/types';
import type { TurnGames } from '@pkgs/turn-game-shared-ts/game-rules';
import {
  changeGameSessionAbsence,
  GameSessionAbsenceAttr,
} from './game-session-absence';
import { GameSessionAvailableAttr } from './game-session-availability';
import { GameSessionAbsencePaused } from './game-session-commands';
import { replaceGameSessionSide } from './game-session-configuration';
import {
  expireGameSession,
  finishGameSession,
  gameSessionWinOrDraw,
} from './game-session-play';
import { changedGameSessions } from './game-session-result';
import { gameSessionStandInEffects } from './game-session-stand-in';
import type { GameSession } from './game-session-state';
import {
  GameSessionsAttr,
  gameSessionPersonSide,
  gameSessionTerminal,
  OPEN_GAME_SESSION_SIDE,
  otherGameSessionSide,
} from './game-session-state';

function departingGameSession(
  game: GameSession,
  person: string,
  now: number,
  rules: TurnGames
): GameSession {
  if (gameSessionTerminal(game)) return game;
  if (
    game.status === 'active' &&
    game.sides.length > 2 &&
    gameSessionPersonSide(game, person) !== null
  )
    return finishGameSession(game, 'draw', now, 'participant withdrew');
  if (game.creator === person) return finishGameSession(game, 'cancelled', now);
  if (game.status === 'configuring')
    return game.sides.reduce(
      (g, side) =>
        g[side].person === person
          ? replaceGameSessionSide(g, side, OPEN_GAME_SESSION_SIDE)
          : g,
      game
    );
  const side = gameSessionPersonSide(game, person);
  return side === null
    ? game
    : finishGameSession(
        game,
        gameSessionWinOrDraw(
          game,
          otherGameSessionSide(side),
          'resignation',
          rules
        ),
        now
      );
}

function spaceWaiting(state: RoomState): boolean {
  const seats = spaceSeatMemberIds(state);
  const away = SpaceMembersRoomAttr.away.from(state);
  return seats.length > 0 && seats.every((id) => Object.hasOwn(away, id));
}

function hostAbsenceChange(state: RoomState, now: number) {
  const pausedAt = GameSessionAbsenceAttr.from(state).pausedAt;
  const waiting = spaceWaiting(state);
  if (waiting && pausedAt === null)
    return changeGameSessionAbsence(state, false, now);
  if (!waiting && pausedAt !== null && GameSessionAvailableAttr.from(state))
    return changeGameSessionAbsence(state, true, now);
  return null;
}

function awayChangeResult(
  state: RoomState,
  ctx: GameCommandContext,
  rules: TurnGames
): HandleResult {
  const absence = hostAbsenceChange(state, ctx.ts);
  const next =
    absence === null ? state : { ...state, ...GameSessionAbsenceAttr(absence) };
  return {
    ok: true,
    events: absence === null ? [] : [GameSessionAbsencePaused({ absence })],
    effects: gameSessionStandInEffects(
      next,
      GameSessionsAttr.from(state).current,
      rules
    ),
  };
}

function endedOrLeftGameSession(
  game: GameSession,
  event: Message,
  ctx: GameCommandContext,
  rules: TurnGames
): GameSession | null {
  if (SpaceEnded.is(event)) return finishGameSession(game, 'cancelled', ctx.ts);
  if (SpaceSeatLeft.is(event))
    return departingGameSession(game, event.payload.memberId, ctx.ts, rules);
  return null;
}

export function reactGameSessionToSpaceEvent(
  state: RoomState,
  ctx: GameCommandContext,
  event: Message,
  rules: TurnGames
): HandleResult | null {
  if (SpaceAwayChanged.is(event)) return awayChangeResult(state, ctx, rules);
  if (!SpaceEnded.is(event) && !SpaceSeatLeft.is(event)) return null;
  const games = GameSessionsAttr.from(state);
  const game = games.current;
  if (game === null || gameSessionTerminal(game)) return null;
  const expired = expireGameSession(game, ctx.ts, rules);
  if (gameSessionTerminal(expired))
    return changedGameSessions({ ...games, current: expired }, ctx, rules);
  const next = endedOrLeftGameSession(expired, event, ctx, rules);
  if (next === null || next === game) return null;
  return changedGameSessions({ ...games, current: next }, ctx, rules);
}
