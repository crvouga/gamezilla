import {
  type LightCyclesConfig,
  type LightCyclesSeat,
  lightCyclesSeatIndex,
  lightCyclesSeatLayout,
} from './light-cycles-config';
import type { Course } from './light-cycles-course';
import type { LightCyclesHeading } from './light-cycles-heading';
import { lightCyclesSpawn } from './light-cycles-spawns';

export type LightCyclesRider = {
  readonly seat: LightCyclesSeat;
  readonly x: number;
  readonly y: number;
  readonly heading: LightCyclesHeading;
  readonly alive: boolean;
  readonly turns: readonly LightCyclesHeading[];
};

export type LightCyclesPhase =
  | 'countdown'
  | 'running'
  | 'round-over'
  | 'completed';
export type LightCyclesCrashCause = 'wall' | 'trail' | 'contested' | 'retired';
export type LightCyclesCrash = {
  readonly seat: LightCyclesSeat;
  readonly x: number;
  readonly y: number;
  readonly cause: LightCyclesCrashCause;
};
export type LightCyclesResultReason = 'target score' | 'round limit';
export type LightCyclesResult = {
  readonly winner: LightCyclesSeat | 'draw';
  readonly reason: LightCyclesResultReason;
};

export type LightCyclesState = Course & {
  readonly seats: readonly LightCyclesSeat[];
  readonly width: number;
  readonly height: number;
  readonly phase: LightCyclesPhase;
  readonly phaseTick: number;
  readonly round: number;
  readonly trails: string;
  readonly riders: readonly LightCyclesRider[];
  readonly scores: readonly number[];
  readonly targetScore: number;
  readonly maxRounds: number;
  readonly roundWinner: LightCyclesSeat | 'draw' | null;
  readonly result: LightCyclesResult | null;
  readonly crashes: readonly LightCyclesCrash[];
};

export const EMPTY_CELL = '.';

export function trailMark(seat: LightCyclesSeat): string {
  return String(lightCyclesSeatIndex(seat));
}

export function cellIndex(
  state: Pick<LightCyclesState, 'width'>,
  x: number,
  y: number
): number {
  return y * state.width + x;
}

export function lightCyclesRoundStart(
  seats: readonly LightCyclesSeat[],
  config: Pick<LightCyclesConfig, 'width' | 'height'>,
  round: number
): Pick<LightCyclesState, 'riders' | 'trails'> {
  const cells = Array.from(
    { length: config.width * config.height },
    () => EMPTY_CELL
  );
  const riders = seats.map((seat, index): LightCyclesRider => {
    const spawn = lightCyclesSpawn(config, seats.length, index, round);
    cells[spawn.y * config.width + spawn.x] = trailMark(seat);
    return {
      seat,
      x: spawn.x,
      y: spawn.y,
      heading: spawn.heading,
      alive: true,
      turns: [],
    };
  });
  return { riders, trails: cells.join('') };
}

export function initialLightCyclesState(
  config: LightCyclesConfig,
  seats: readonly LightCyclesSeat[]
): LightCyclesState {
  const layout = lightCyclesSeatLayout(seats);
  if (layout === null)
    throw new Error('Light Cycles seats must be 2, 3 or 4 riders in order');
  return {
    seats: layout,
    width: config.width,
    height: config.height,
    phase: 'countdown',
    phaseTick: 0,
    round: 1,
    ...lightCyclesRoundStart(layout, config, 1),
    scores: layout.map(() => 0),
    targetScore: config.targetScore,
    maxRounds: config.maxRounds,
    roundWinner: null,
    result: null,
    crashes: [],
  };
}

export function plannedHeading(rider: LightCyclesRider): LightCyclesHeading {
  return rider.turns.at(-1) ?? rider.heading;
}

export function lightCyclesRider(
  state: LightCyclesState,
  seat: string
): LightCyclesRider | null {
  return state.riders.find((rider) => rider.seat === seat) ?? null;
}
