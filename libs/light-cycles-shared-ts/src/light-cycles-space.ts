import { present } from '@pkgs/assert-root-shared-ts/present';
import { courseLayout, gateExit } from './light-cycles-course';
import {
  LIGHT_CYCLES_HEADINGS,
  type LightCyclesCell,
  legalHeadings,
  stepCell,
} from './light-cycles-heading';
import {
  EMPTY_CELL,
  type LightCyclesRider,
  type LightCyclesState,
} from './light-cycles-state';

type Arena = Pick<
  LightCyclesState,
  'trails' | 'width' | 'height' | 'circuit' | 'gates'
>;

export function openCellIndex(arena: Arena, cell: LightCyclesCell) {
  if (cell.x < 0 || cell.y < 0) return null;
  if (cell.x >= arena.width || cell.y >= arena.height) return null;
  const index = cell.y * arena.width + cell.x;
  if (courseLayout(arena)?.solid.has(index)) return null;
  return arena.trails[index] === EMPTY_CELL ? index : null;
}

export function reachableSpace(
  arena: Arena,
  start: LightCyclesCell,
  limit: number
): number {
  const first = openCellIndex(arena, start);
  if (first === null) return 0;
  const seen = new Set<number>([first]);
  const frontier: LightCyclesCell[] = [start];
  for (let next = 0; next < frontier.length && seen.size < limit; next++) {
    const cell = present(frontier[next], 'frontier[next]');
    for (const heading of LIGHT_CYCLES_HEADINGS) {
      const neighbour = gateExit(arena, stepCell(cell, heading));
      const index = openCellIndex(arena, neighbour);
      if (index === null || seen.has(index) || seen.size >= limit) continue;
      seen.add(index);
      frontier.push(neighbour);
    }
  }
  return seen.size;
}

export function contestableCells(
  state: LightCyclesState,
  rider: LightCyclesRider
): ReadonlySet<number> {
  const cells = new Set<number>();
  for (const other of state.riders) {
    if (!other.alive || other.seat === rider.seat) continue;
    for (const heading of legalHeadings(other.heading)) {
      const index = openCellIndex(
        state,
        gateExit(state, stepCell(other, heading))
      );
      if (index !== null) cells.add(index);
    }
  }
  return cells;
}

export function stepDistances(
  arena: Arena,
  sources: readonly LightCyclesCell[]
): Int32Array {
  const distances = new Int32Array(arena.width * arena.height).fill(-1);
  const frontier: LightCyclesCell[] = [];
  for (const source of sources) {
    const index = openCellIndex(arena, source);
    if (index === null || distances[index] !== -1) continue;
    distances[index] = 0;
    frontier.push(source);
  }
  for (let next = 0; next < frontier.length; next++) {
    const cell = present(frontier[next], 'frontier[next]');
    const distance = present(
      distances[cell.y * arena.width + cell.x],
      'distances[cell]'
    );
    for (const heading of LIGHT_CYCLES_HEADINGS) {
      const neighbour = gateExit(arena, stepCell(cell, heading));
      const index = openCellIndex(arena, neighbour);
      if (index === null || distances[index] !== -1) continue;
      distances[index] = distance + 1;
      frontier.push(neighbour);
    }
  }
  return distances;
}

export function rivalNextCells(
  state: LightCyclesState,
  rider: LightCyclesRider
): readonly LightCyclesCell[] {
  return state.riders
    .filter((other) => other.alive && other.seat !== rider.seat)
    .flatMap((other) =>
      legalHeadings(other.heading).map((heading) =>
        gateExit(state, stepCell(other, heading))
      )
    );
}

export function ownedSpace(
  arena: Arena,
  start: LightCyclesCell,
  rivals: Int32Array,
  limit: number
): number {
  const mine = stepDistances(arena, [start]);
  let owned = 0;
  for (let index = 0; index < mine.length && owned < limit; index++) {
    const distance = present(mine[index], 'mine[index]');
    const rival = present(rivals[index], 'rivals[index]');
    if (distance !== -1 && (rival === -1 || distance < rival)) owned++;
  }
  return owned;
}
