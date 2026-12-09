import { present } from '@pkgs/assert-root-shared-ts/present';
import { CELLS, cellIndex, SHIPS } from './battleship-board';
import { allPlacements, drawIndex } from './battleship-fleet';
import type { ShotIntel } from './battleship-intel';

const HIT_WEIGHT = 20;
const HIT_WEIGHTS = Array.from({ length: 6 }, (_, n) => HIT_WEIGHT ** n);
const PLACEMENTS = new Map(
  [...new Set(SHIPS.map((ship) => ship.length))].map((length) => [
    length,
    Uint8Array.from(
      allPlacements(length).flatMap((placement) =>
        placement.cells.map((cell) =>
          present(cellIndex(cell), 'cellIndex(cell)')
        )
      )
    ),
  ])
);

const BLOCKED = new Uint8Array(CELLS.length);
const UNRESOLVED = new Uint8Array(CELLS.length);
const TARGETED = new Uint8Array(CELLS.length);
const DENSITY = new Float64Array(CELLS.length);

function fillMasks(intel: ShotIntel): void {
  BLOCKED.fill(0);
  UNRESOLVED.fill(0);
  TARGETED.fill(0);
  for (const cell of intel.misses) {
    const idx = cellIndex(cell);
    if (idx !== null) BLOCKED[idx] = 1;
  }
  for (const cell of intel.attributed) {
    const idx = cellIndex(cell);
    if (idx !== null) BLOCKED[idx] = 1;
  }
  for (const cell of intel.unresolved) {
    const idx = cellIndex(cell);
    if (idx !== null) UNRESOLVED[idx] = 1;
  }
  for (const cell of intel.targeted) {
    const idx = cellIndex(cell);
    if (idx !== null) TARGETED[idx] = 1;
  }
}

function placementCovered(
  flat: Uint8Array,
  offset: number,
  length: number
): number {
  let covered = 0;
  for (let i = 0; i < length; i++) {
    const idx = flat[offset + i] ?? 0;
    if (BLOCKED[idx] !== 0) return -1;
    if (UNRESOLVED[idx] !== 0) covered += 1;
  }
  return covered;
}

function addPlacementAt(
  flat: Uint8Array,
  offset: number,
  length: number
): void {
  const covered = placementCovered(flat, offset, length);
  if (covered < 0) return;
  const weight = HIT_WEIGHTS[covered] ?? HIT_WEIGHT ** covered;
  for (let i = 0; i < length; i++) {
    const idx = flat[offset + i] ?? 0;
    if (TARGETED[idx] === 0) DENSITY[idx] = (DENSITY[idx] ?? 0) + weight;
  }
}

function addShipPlacements(flat: Uint8Array, length: number): void {
  const count = flat.length / length;
  for (let p = 0; p < count; p++) addPlacementAt(flat, p * length, length);
}

function computeDensity(intel: ShotIntel): Float64Array {
  fillMasks(intel);
  DENSITY.fill(0);
  for (const ship of intel.afloat) {
    const flat = PLACEMENTS.get(ship.length);
    if (flat !== undefined) addShipPlacements(flat, ship.length);
  }
  return DENSITY;
}

export function shotDensity(intel: ShotIntel): ReadonlyMap<string, number> {
  const density = computeDensity(intel);
  const result = new Map<string, number>();
  for (let idx = 0; idx < CELLS.length; idx++) {
    const weight = density[idx] ?? 0;
    if (weight > 0) result.set(present(CELLS[idx], 'CELLS[idx]'), weight);
  }
  return result;
}

export function densestCell(
  intel: ShotIntel,
  random: () => number
): string | null {
  if (intel.legal.length === 0) return null;
  const density = computeDensity(intel);
  let best = -1;
  for (const cell of intel.legal) {
    const idx = cellIndex(cell);
    const weight = idx === null ? 0 : (density[idx] ?? 0);
    if (weight > best) best = weight;
  }
  const densest: string[] = [];
  for (const cell of intel.legal) {
    const idx = cellIndex(cell);
    const weight = idx === null ? 0 : (density[idx] ?? 0);
    if (weight === best) densest.push(cell);
  }
  return present(
    densest[drawIndex(random, densest.length)],
    'densest[drawIndex(random, densest.length)]'
  );
}
