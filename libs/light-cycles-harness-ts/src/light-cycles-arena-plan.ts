import type { LightCyclesSeat } from '@libs/light-cycles-shared-ts/light-cycles-config';
import type {
  LightCyclesCrash,
  LightCyclesRider,
  LightCyclesState,
} from '@libs/light-cycles-shared-ts/light-cycles-state';
import { present } from '@pkgs/assert-root-shared-ts/present';
import {
  cellName,
  LIGHT_CYCLES_RIDER_NAMES,
  type LightCyclesBoardShown,
  type LightCyclesCell,
  type LightCyclesDirection,
  type LightCyclesRiderName,
} from './light-cycles-board-view';

export type LightCyclesPlacement = LightCyclesCell & {
  readonly heading: LightCyclesDirection;
  readonly riding: boolean;
};

export type LightCyclesArenaPlan = {
  readonly placed: Partial<Record<LightCyclesRiderName, LightCyclesPlacement>>;
  readonly trails: Partial<Record<LightCyclesRiderName, LightCyclesCell[]>>;
  readonly anyTrails: readonly LightCyclesCell[];
  readonly crashedAside?: readonly LightCyclesRiderName[];
};

export const EMPTY_ARENA_PLAN: LightCyclesArenaPlan = {
  placed: {},
  trails: {},
  anyTrails: [],
};

const SEATS: readonly LightCyclesSeat[] = ['white', 'black', 'red', 'blue'];
const STEP: Readonly<
  Record<LightCyclesDirection, { readonly dx: number; readonly dy: number }>
> = {
  up: { dx: 0, dy: -1 },
  right: { dx: 1, dy: 0 },
  down: { dx: 0, dy: 1 },
  left: { dx: -1, dy: 0 },
};

const LANES: readonly LightCyclesPlacement[] = [
  { column: 38, row: 25, heading: 'left', riding: true },
  { column: 3, row: 3, heading: 'right', riding: true },
  { column: 38, row: 23, heading: 'left', riding: true },
];

function behind(
  cell: LightCyclesCell,
  heading: LightCyclesDirection
): LightCyclesCell {
  const step = STEP[heading];
  return { column: cell.column - step.dx, row: cell.row - step.dy };
}

export function placements(
  plan: LightCyclesArenaPlan,
  count: number
): LightCyclesPlacement[] {
  const lanes = [...LANES];
  return LIGHT_CYCLES_RIDER_NAMES.slice(0, count).map((name) => {
    const placed = plan.placed[name];
    if (placed !== undefined) return placed;
    const lane = lanes.shift();
    if (lane === undefined)
      throw new Error('No lane left for an unplaced rider');
    return plan.crashedAside?.includes(name) === true
      ? { ...lane, riding: false }
      : lane;
  });
}

function markCell(
  cells: string[],
  width: number,
  cell: LightCyclesCell,
  index: number
): void {
  const at = (cell.row - 1) * width + (cell.column - 1);
  if (cells[at] !== '.' && cells[at] !== String(index))
    throw new Error(`Two trails share column ${cellName(cell)}`);
  cells[at] = String(index);
}

type RiderContext = {
  readonly plan: LightCyclesArenaPlan;
  readonly oneStepBefore: boolean;
  readonly mark: (cell: LightCyclesCell, index: number) => void;
  readonly crashes: LightCyclesCrash[];
};

function riderEntry(
  context: RiderContext,
  placed: LightCyclesPlacement,
  index: number
): LightCyclesRider {
  const { plan, oneStepBefore, mark, crashes } = context;
  const name = present(
    LIGHT_CYCLES_RIDER_NAMES[index],
    'the rider name for this seat'
  );
  const seat = present(SEATS[index], 'the seat for this rider');
  for (const cell of plan.trails[name] ?? []) mark(cell, index);
  const start =
    oneStepBefore && placed.riding ? behind(placed, placed.heading) : placed;
  mark(start, index);
  if (!placed.riding)
    crashes.push({
      seat,
      x: placed.column - 1,
      y: placed.row - 1,
      cause: 'trail',
    });
  return {
    seat,
    x: start.column - 1,
    y: start.row - 1,
    heading: placed.heading,
    alive: placed.riding,
    turns: [],
  };
}

function ownerOf(plan: LightCyclesArenaPlan, count: number): number {
  return Math.max(
    0,
    LIGHT_CYCLES_RIDER_NAMES.slice(0, count).findIndex(
      (name) => plan.placed[name] === undefined
    )
  );
}

export function arenaState(
  saved: LightCyclesState,
  plan: LightCyclesArenaPlan,
  oneStepBefore: boolean
): LightCyclesState {
  const count = saved.seats.length;
  const cells = Array.from({ length: saved.width * saved.height }, () => '.');
  const mark = (cell: LightCyclesCell, index: number) =>
    markCell(cells, saved.width, cell, index);
  const crashes: LightCyclesCrash[] = [];
  const context: RiderContext = { plan, oneStepBefore, mark, crashes };
  const riders = placements(plan, count).map((placed, index) =>
    riderEntry(context, placed, index)
  );
  const owner = ownerOf(plan, count);
  for (const cell of plan.anyTrails) mark(cell, owner);
  return {
    ...saved,
    phase: 'running',
    phaseTick: 3,
    riders,
    trails: cells.join(''),
    crashes,
    result: null,
  };
}

type RiderOf = (
  name: LightCyclesRiderName
) => LightCyclesBoardShown['riders'][number] | undefined;

function placementHolds(
  rider: LightCyclesBoardShown['riders'][number] | undefined,
  placed: LightCyclesPlacement
): boolean {
  return (
    rider !== undefined &&
    rider.column === placed.column &&
    rider.row === placed.row &&
    rider.riding === placed.riding &&
    (!placed.riding || rider.heading === placed.heading)
  );
}

function placementsHold(plan: LightCyclesArenaPlan, riderOf: RiderOf): boolean {
  for (const name of LIGHT_CYCLES_RIDER_NAMES) {
    const placed = plan.placed[name];
    if (placed !== undefined && !placementHolds(riderOf(name), placed))
      return false;
  }
  return true;
}

function trailsHold(plan: LightCyclesArenaPlan, riderOf: RiderOf): boolean {
  for (const name of LIGHT_CYCLES_RIDER_NAMES) {
    const cells = plan.trails[name];
    if (cells === undefined) continue;
    const trail = riderOf(name)?.trail ?? [];
    if (!cells.every((cell) => trail.includes(cellName(cell)))) return false;
  }
  return true;
}

function crashedAsideHold(
  plan: LightCyclesArenaPlan,
  riderOf: RiderOf
): boolean {
  return (plan.crashedAside ?? []).every(
    (name) => riderOf(name)?.riding === false
  );
}

function anyTrailsHold(
  plan: LightCyclesArenaPlan,
  board: LightCyclesBoardShown
): boolean {
  return plan.anyTrails.every((cell) =>
    board.riders.some((rider) => rider.trail.includes(cellName(cell)))
  );
}

export function planHolds(
  plan: LightCyclesArenaPlan,
  board: LightCyclesBoardShown
): boolean {
  const riderOf: RiderOf = (name) =>
    board.riders.find((rider) => rider.name === name);
  return (
    placementsHold(plan, riderOf) &&
    trailsHold(plan, riderOf) &&
    crashedAsideHold(plan, riderOf) &&
    anyTrailsHold(plan, board)
  );
}
