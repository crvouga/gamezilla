import { present } from '@pkgs/assert-root-shared-ts/present';
import { CELLS, SHIPS } from './battleship-board';
import { allPlacements, drawIndex } from './battleship-fleet';
import type { ShotIntel } from './battleship-intel';

const HIT_WEIGHT = 20;
const BIT_BLOCKED = 1;
const BIT_UNRESOLVED = 2;
const BIT_TARGETED = 4;
const CELL_INDEX = new Map<string, number>(
  CELLS.map((cell, index): [string, number] => [cell, index])
);
const PLACEMENTS = new Map<number, readonly (readonly number[])[]>(
  [...new Set(SHIPS.map((ship) => ship.length))].map((length) => [
    length,
    allPlacements(length).map((placement) =>
      placement.cells.map((cell) => present(CELL_INDEX.get(cell), 'CELL_INDEX'))
    ),
  ])
);

function markBit(
  flags: Uint8Array,
  cells: Iterable<string>,
  bit: number
): void {
  for (const cell of cells) {
    const index = CELL_INDEX.get(cell);
    if (index !== undefined) flags[index] = (flags[index] ?? 0) | bit;
  }
}

function addPlacementWeight(
  density: Float64Array,
  cells: readonly number[],
  flags: Uint8Array
): void {
  let covered = 0;
  for (const index of cells) {
    const flag = flags[index] ?? 0;
    if ((flag & BIT_BLOCKED) !== 0) return;
    if ((flag & BIT_UNRESOLVED) !== 0) covered += 1;
  }
  const weight = HIT_WEIGHT ** covered;
  for (const index of cells) {
    if (((flags[index] ?? 0) & BIT_TARGETED) === 0) {
      density[index] = (density[index] ?? 0) + weight;
    }
  }
}

function densityScores(intel: ShotIntel): Float64Array {
  const flags = new Uint8Array(CELLS.length);
  markBit(flags, intel.misses, BIT_BLOCKED);
  markBit(flags, intel.attributed, BIT_BLOCKED);
  markBit(flags, intel.unresolved, BIT_UNRESOLVED);
  markBit(flags, intel.targeted, BIT_TARGETED);
  const density = new Float64Array(CELLS.length);
  for (const ship of intel.afloat) {
    for (const cells of PLACEMENTS.get(ship.length) ?? []) {
      addPlacementWeight(density, cells, flags);
    }
  }
  return density;
}

export function shotDensity(intel: ShotIntel): ReadonlyMap<string, number> {
  const scores = densityScores(intel);
  const density = new Map<string, number>();
  for (let index = 0; index < scores.length; index += 1) {
    const score = scores[index] ?? 0;
    if (score > 0) density.set(present(CELLS[index], 'CELLS[index]'), score);
  }
  return density;
}

export function densestCell(
  intel: ShotIntel,
  random: () => number
): string | null {
  if (intel.legal.length === 0) return null;
  const scores = densityScores(intel);
  let best = -1;
  let densest: string[] = [];
  for (const cell of intel.legal) {
    const index = CELL_INDEX.get(cell);
    const weight = index === undefined ? 0 : (scores[index] ?? 0);
    if (weight > best) {
      best = weight;
      densest = [cell];
    } else if (weight === best) {
      densest.push(cell);
    }
  }
  return present(
    densest[drawIndex(random, densest.length)],
    'densest[drawIndex(random, densest.length)]'
  );
}
