import { present } from '@pkgs/assert-root-shared-ts/present';
import { SHIPS } from './battleship-board';
import { allPlacements, drawIndex } from './battleship-fleet';
import type { ShotIntel } from './battleship-intel';

const HIT_WEIGHT = 20;
const PLACEMENTS = new Map(
  [...new Set(SHIPS.map((ship) => ship.length))].map((length) => [
    length,
    allPlacements(length).map((placement) => placement.cells),
  ])
);

function addPlacementWeight(
  density: Map<string, number>,
  cells: readonly string[],
  intel: ShotIntel,
  unresolved: ReadonlySet<string>
): void {
  if (
    cells.some((cell) => intel.misses.has(cell) || intel.attributed.has(cell))
  )
    return;
  const covered = cells.filter((cell) => unresolved.has(cell)).length;
  const weight = HIT_WEIGHT ** covered;
  for (const cell of cells)
    if (!intel.targeted.has(cell))
      density.set(cell, (density.get(cell) ?? 0) + weight);
}
export function shotDensity(intel: ShotIntel): ReadonlyMap<string, number> {
  const unresolved = new Set(intel.unresolved);
  const density = new Map<string, number>();
  for (const ship of intel.afloat)
    for (const cells of PLACEMENTS.get(ship.length) ?? [])
      addPlacementWeight(density, cells, intel, unresolved);
  return density;
}
export function densestCell(
  intel: ShotIntel,
  random: () => number
): string | null {
  if (intel.legal.length === 0) return null;
  const density = shotDensity(intel);
  const weightOf = (cell: string) => density.get(cell) ?? 0;
  const best = Math.max(...intel.legal.map(weightOf));
  const densest = intel.legal.filter((cell) => weightOf(cell) === best);
  return present(
    densest[drawIndex(random, densest.length)],
    'densest[drawIndex(random, densest.length)]'
  );
}
