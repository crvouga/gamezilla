import type { TurnGames } from '@pkgs/turn-game-shared-ts/game-rules';
import type { MultiplayerGame, MultiplayerSide } from './game-state';
import {
  awaitingSetups,
  bothHaveMoved,
  endMultiplayerGame,
} from './game-state';
import {
  multiplayerSideOf,
  multiplayerSides,
  multiplayerStoredClock,
  withMultiplayerClock,
} from './multiplayer-roster';
import type { ClockSpeed } from './time-control';
import {
  incrementMs,
  isDailyTimeControl,
  startingMs,
  timeControlOf,
} from './time-control';

export const FIRST_MOVE_MS = 30_000;

export const SETUP_MS = 120_000;

type ClockFields = Pick<
  MultiplayerGame,
  | 'turn'
  | 'white_id'
  | 'black_id'
  | 'red_id'
  | 'blue_id'
  | 'outcome'
  | 'revision'
  | 'time_control'
  | 'white_ms'
  | 'black_ms'
  | 'red_ms'
  | 'blue_ms'
  | 'clock_at_ms'
  | 'paused_at_ms'
  | 'setup_ready'
>;

export function sideToMove(
  game: Pick<
    MultiplayerGame,
    'turn' | 'white_id' | 'black_id' | 'red_id' | 'blue_id'
  >
): MultiplayerSide {
  return multiplayerSideOf(game, game.turn) ?? 'white';
}

function timed(game: ClockFields): boolean {
  return (
    game.time_control !== null &&
    game.clock_at_ms !== null &&
    game.white_ms !== null &&
    game.black_ms !== null
  );
}

function daily(game: Pick<MultiplayerGame, 'time_control'>): boolean {
  return isDailyTimeControl(game.time_control);
}

function firstMoveMs(game: Pick<MultiplayerGame, 'time_control'>): number {
  return daily(game) ? startingMs(game.time_control) : FIRST_MOVE_MS;
}

function setupMs(game: Pick<MultiplayerGame, 'time_control'>): number {
  return daily(game) ? startingMs(game.time_control) : SETUP_MS;
}

export function clockRunning(game: ClockFields): boolean {
  return (
    game.outcome === 'ongoing' &&
    game.paused_at_ms === null &&
    timed(game) &&
    !awaitingSetups(game) &&
    (bothHaveMoved(game) || daily(game))
  );
}

export function clockLeftMs(
  game: ClockFields,
  side: MultiplayerSide,
  nowMs: number
): number {
  const stored = multiplayerStoredClock(game, side);
  if (
    game.outcome !== 'ongoing' ||
    !timed(game) ||
    awaitingSetups(game) ||
    (!bothHaveMoved(game) && !daily(game)) ||
    sideToMove(game) !== side
  )
    return stored;
  const at = game.paused_at_ms ?? nowMs;
  return Math.max(0, stored - (at - (game.clock_at_ms ?? at)));
}

export function multiplayerDeadlineMs(game: ClockFields): number | null {
  if (game.outcome !== 'ongoing' || game.paused_at_ms !== null || !timed(game))
    return null;
  const startedAt = game.clock_at_ms ?? 0;
  if (awaitingSetups(game)) return startedAt + setupMs(game);
  if (!bothHaveMoved(game)) return startedAt + firstMoveMs(game);
  const side = sideToMove(game);
  return startedAt + multiplayerStoredClock(game, side);
}

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

const LOW_ON_TIME_MS: Readonly<Record<Exclude<ClockSpeed, 'daily'>, number>> = {
  bullet: 10_000,
  blitz: 20_000,
  rapid: 30_000,
  classical: 60_000,
};

export function lowOnTimeLimitMs(
  timeControl: string | null | undefined
): number {
  const control = timeControlOf(timeControl);
  if (control === null) return 0;
  const speed = control.speed.split(':').at(-1)! as ClockSpeed;
  if (speed !== 'daily') return LOW_ON_TIME_MS[speed];
  return control.daysPerMove === 1 ? 6 * HOUR_MS : DAY_MS;
}

export function clockLowOnTime(
  game: ClockFields,
  side: MultiplayerSide,
  nowMs: number
): boolean {
  return (
    clockRunning(game) &&
    sideToMove(game) === side &&
    clockLeftMs(game, side, nowMs) <= lowOnTimeLimitMs(game.time_control)
  );
}

export function lowOnTimeAtMs(game: ClockFields): number | null {
  const deadline = clockRunning(game) ? multiplayerDeadlineMs(game) : null;
  return deadline === null
    ? null
    : deadline - lowOnTimeLimitMs(game.time_control);
}

export function settleMultiplayerClock(
  game: MultiplayerGame,
  nowMs: number,
  rules: TurnGames
): MultiplayerGame {
  if (game.turn === '') return game;
  const deadline = multiplayerDeadlineMs(game);
  if (deadline === null || nowMs < deadline) return game;
  const group = multiplayerSides(game).length > 2;
  if (awaitingSetups(game))
    return endMultiplayerGame(game, group ? 'draw' : 'aborted', 'setup missed');
  if (!bothHaveMoved(game))
    return endMultiplayerGame(
      group ? withMultiplayerClock(game, sideToMove(game), 0) : game,
      group ? 'draw' : 'aborted',
      'first move missed'
    );
  const turns = rules.turnsForPosition(game.fen);
  if (turns === undefined) return game;
  const flagged = sideToMove(game);
  const out = withMultiplayerClock(game, flagged, 0);
  if (group) return endMultiplayerGame(out, 'draw', 'timeout');
  if (!turns.canWin(game.fen, flagged === 'white' ? 'black' : 'white'))
    return endMultiplayerGame(out, 'draw', 'timeout vs insufficient material');
  return endMultiplayerGame(
    out,
    flagged === 'white' ? 'black' : 'white',
    'timeout'
  );
}

export function stopMultiplayerClock(
  before: MultiplayerGame,
  after: MultiplayerGame,
  nowMs: number
): MultiplayerGame {
  if (
    after.outcome === 'ongoing' ||
    before.outcome !== 'ongoing' ||
    !timed(before) ||
    (!bothHaveMoved(before) && !daily(before))
  )
    return after;
  if (after.revision !== before.revision) return after;
  const side = sideToMove(before);
  const stored = multiplayerStoredClock(after, side);
  const left = Math.min(stored, clockLeftMs(before, side, nowMs));
  return withMultiplayerClock(after, side, left);
}

export function spendMultiplayerClock(
  game: MultiplayerGame,
  nowMs: number
): MultiplayerGame {
  if (!timed(game)) return game;
  if (daily(game)) {
    const full = startingMs(game.time_control);
    const reset = multiplayerSides(game).reduce(
      (current, side) => withMultiplayerClock(current, side, full),
      game
    );
    return { ...reset, clock_at_ms: nowMs };
  }
  if (!bothHaveMoved(game)) return { ...game, clock_at_ms: nowMs };
  const side = sideToMove(game);
  const left = clockLeftMs(game, side, nowMs) + incrementMs(game.time_control);
  return {
    ...withMultiplayerClock(game, side, left),
    clock_at_ms: nowMs,
  };
}
