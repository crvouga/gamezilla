import { present } from '@pkgs/assert-root-shared-ts/present';
import {
  type LightCyclesConfig,
  type LightCyclesRiderCount,
  type LightCyclesSeat,
  lightCyclesSeatLayout,
} from './light-cycles-config';
import { validCourse } from './light-cycles-course';
import { isReversal } from './light-cycles-heading';
import { lightCyclesLeader, reachedTarget } from './light-cycles-round';
import {
  type LightCyclesRider,
  type LightCyclesState,
  lightCyclesRoundStart,
  trailMark,
} from './light-cycles-state';

function count(value: number, minimum: number, maximum: number): boolean {
  return Number.isSafeInteger(value) && value >= minimum && value <= maximum;
}

const INVALID_TRAIL_CELL = {
  2: /[^.01]/,
  3: /[^.012]/,
  4: /[^.0123]/,
} satisfies Record<LightCyclesRiderCount, RegExp>;

function matchesConfig(
  state: LightCyclesState,
  config: LightCyclesConfig
): boolean {
  return (
    state.width === config.width &&
    state.height === config.height &&
    state.targetScore === config.targetScore &&
    state.maxRounds === config.maxRounds &&
    count(state.round, 1, config.maxRounds) &&
    count(state.phaseTick, 0, Number.MAX_SAFE_INTEGER)
  );
}

function validRiderSeats(
  state: LightCyclesState,
  seats: readonly LightCyclesSeat[]
): boolean {
  return (
    state.riders.length === seats.length &&
    state.riders.every((rider, index) => rider.seat === seats[index])
  );
}

function validShape(state: LightCyclesState, config: LightCyclesConfig) {
  const seats = lightCyclesSeatLayout(state.seats);
  if (seats === null) return false;
  return (
    matchesConfig(state, config) &&
    validRiderSeats(state, seats) &&
    state.scores.length === seats.length &&
    state.scores.every((score) =>
      count(score, 0, state.overtime ? config.maxRounds : config.targetScore)
    ) &&
    state.trails.length === config.width * config.height &&
    !INVALID_TRAIL_CELL[seats.length].test(state.trails)
  );
}

function validTurns(rider: LightCyclesRider, maxQueuedTurns: number): boolean {
  if (rider.turns.length > maxQueuedTurns) return false;
  if (!rider.alive && rider.turns.length > 0) return false;
  let previous = rider.heading;
  for (const turn of rider.turns) {
    if (turn === previous || isReversal(previous, turn)) return false;
    previous = turn;
  }
  return true;
}

function validRiders(state: LightCyclesState, config: LightCyclesConfig) {
  const cells = new Set<number>();
  for (const rider of state.riders) {
    if (!count(rider.x, 0, state.width - 1)) return false;
    if (!count(rider.y, 0, state.height - 1)) return false;
    const index = rider.y * state.width + rider.x;
    if (state.trails[index] !== trailMark(rider.seat)) return false;
    if (rider.alive && cells.has(index)) return false;
    if (rider.alive) cells.add(index);
    if (!validTurns(rider, config.maxQueuedTurns)) return false;
  }
  return true;
}

function validCrashes(state: LightCyclesState): boolean {
  const seen = new Set<string>();
  for (const crash of state.crashes) {
    const rider = state.riders.find((item) => item.seat === crash.seat);
    if (rider === undefined || rider.alive || seen.has(crash.seat))
      return false;
    if (rider.x !== crash.x || rider.y !== crash.y) return false;
    if (state.phase === 'countdown' && crash.cause !== 'retired') return false;
    seen.add(crash.seat);
  }
  return state.riders.every((rider) => rider.alive || seen.has(rider.seat));
}

function validScores(state: LightCyclesState): boolean {
  const total = state.scores.reduce((sum, score) => sum + score, 0);
  const finished =
    state.phase === 'round-over' || state.phase === 'completed'
      ? state.round
      : state.round - 1;
  if (total > finished) return false;
  if (state.phase === 'completed') {
    if (!state.overtime || !state.roundWinner || state.roundWinner === 'draw')
      return true;
    const i = state.seats.indexOf(state.roundWinner);
    const score = state.scores[i] ?? 0;
    if (score === 0) return false;
    const before = { ...state, scores: state.scores.with(i, score - 1) };
    return !before.scores.some((_, index) => reachedTarget(before, index));
  }
  return !state.scores.some((_, index) => reachedTarget(state, index));
}

function validCountdown(state: LightCyclesState, config: LightCyclesConfig) {
  const start = lightCyclesRoundStart(state.seats, config, state.round);
  return (
    state.phaseTick < config.countdownTicks &&
    state.trails === start.trails &&
    state.riders.every((rider, index) => {
      const spawn = present(start.riders[index], 'start.riders[index]');
      return (
        rider.x === spawn.x &&
        rider.y === spawn.y &&
        rider.heading === spawn.heading
      );
    })
  );
}

function validRoundWinner(state: LightCyclesState): boolean {
  const alive = state.riders.filter((rider) => rider.alive);
  if (alive.length > 1) return false;
  if (state.riders.some((rider) => rider.turns.length > 0)) return false;
  const winner =
    alive.length === 1 ? present(alive[0], 'alive[0]').seat : 'draw';
  return state.roundWinner === winner;
}

function validResult(state: LightCyclesState): boolean {
  const result = state.result;
  if (result === null || state.phaseTick !== 0) return false;
  if (result.reason === 'round limit')
    return (
      state.round === state.maxRounds &&
      !state.scores.some((_, index) => reachedTarget(state, index)) &&
      result.winner === lightCyclesLeader(state)
    );
  return (
    result.winner !== 'draw' &&
    result.winner === state.roundWinner &&
    reachedTarget(state, state.seats.indexOf(result.winner))
  );
}

function validPhase(state: LightCyclesState, config: LightCyclesConfig) {
  const playing = state.phase === 'countdown' || state.phase === 'running';
  if (playing) {
    if (state.result !== null) return false;
    if ((state.roundWinner === null) !== (state.round === 1)) return false;
    return state.phase === 'running' || validCountdown(state, config);
  }
  if (!validRoundWinner(state)) return false;
  if (state.phase === 'completed') return validResult(state);
  return (
    state.result === null &&
    state.round < state.maxRounds &&
    state.phaseTick < config.roundOverTicks
  );
}

export function isValidLightCyclesState(
  state: LightCyclesState,
  config: LightCyclesConfig
): boolean {
  return (
    validShape(state, config) &&
    validCourse(state) &&
    validRiders(state, config) &&
    validCrashes(state) &&
    validScores(state) &&
    validPhase(state, config)
  );
}
