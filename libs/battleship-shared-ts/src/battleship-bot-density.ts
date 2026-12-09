import { present } from '@pkgs/assert-root-shared-ts/present';
import { CELLS, SHIPS } from './battleship-board';
import { allPlacements, drawIndex } from './battleship-fleet';
import type { ShotIntel } from './battleship-intel';

const HIT_WEIGHT = 20;
const WEIGHTS = [1, 20, 400, 8_000, 160_000, 3_200_000] as const;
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

type DensityMasks = {
  readonly blocked: Uint8Array;
  readonly unresolved: Uint8Array;
  readonly targeted: Uint8Array;
};

function markCells(mask: Uint8Array, cells: Iterable<string>): void {
  for (const cell of cells) {
    const index = CELL_INDEX.get(cell);
    if (index !== undefined) mask[index] = 1;
  }
}

function addPlacementWeight(
  density: Float64Array,
  cells: readonly number[],
  masks: DensityMasks
): void {
  let covered = 0;
  for (const index of cells) {
    if (masks.blocked[index] === 1) return;
    covered += masks.unresolved[index] ?? 0;
  }
  const weight = WEIGHTS[covered] ?? HIT_WEIGHT ** covered;
  for (const index of cells) {
    if (masks.targeted[index] === 0) {
      density[index] = (density[index] ?? 0) + weight;
    }
  }
}

function densityScores(intel: ShotIntel): Float64Array {
  const blocked = new Uint8Array(CELLS.length);
  markCells(blocked, intel.misses);
  markCells(blocked, intel.attributed);
  const unresolved = new Uint8Array(CELLS.length);
  markCells(unresolved, intel.unresolved);
  const targeted = new Uint8Array(CELLS.length);
  markCells(targeted, intel.targeted);
  const masks: DensityMasks = { blocked, unresolved, targeted };
  const density = new Float64Array(CELLS.length);
  for (const ship of intel.afloat) {
    for (const cells of PLACEMENTS.get(ship.length) ?? []) {
      addPlacementWeight(density, cells, masks);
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
