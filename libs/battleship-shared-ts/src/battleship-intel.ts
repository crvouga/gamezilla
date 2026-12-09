import {
  offsetCell,
  SHIPS,
  type Ship,
  type ShipId,
  shipLength,
} from './battleship-board';
import { ORIENTATIONS, placementCells } from './battleship-fleet';
import {
  type BattleshipPosition,
  type Shot,
  untargetedCells,
} from './battleship-position';

export type ShotIntel = {
  readonly legal: readonly string[];
  readonly targeted: ReadonlySet<string>;
  readonly misses: ReadonlySet<string>;
  readonly attributed: ReadonlySet<string>;
  readonly unresolved: readonly string[];
  readonly afloat: readonly Ship[];
};

function sunkRun(
  shot: Shot & { readonly ship: ShipId },
  hits: ReadonlySet<string>,
  attributed: ReadonlySet<string>
): readonly string[] {
  const length = shipLength(shot.ship);
  for (const orientation of ORIENTATIONS) {
    const delta = orientation === 'h' ? { dc: 1, dr: 0 } : { dc: 0, dr: 1 };
    for (let before = 0; before < length; before++) {
      const bow = offsetCell(shot.cell, delta, -before);
      const cells =
        bow === null ? null : placementCells({ bow, orientation }, length);
      if (
        cells !== null &&
        cells.every((cell) => hits.has(cell) && !attributed.has(cell))
      )
        return cells;
    }
  }
  return [shot.cell];
}
export function sunkShipCells(
  shots: readonly Shot[]
): ReadonlyMap<ShipId, readonly string[]> {
  const hits = new Set<string>();
  const attributed = new Set<string>();
  const sunk = new Map<ShipId, readonly string[]>();
  for (const shot of shots) {
    if (shot.outcome === 'miss') continue;
    hits.add(shot.cell);
    const ship = shot.ship;
    if (ship === undefined) continue;
    const cells = sunkRun({ ...shot, ship }, hits, attributed);
    for (const cell of cells) attributed.add(cell);
    sunk.set(ship, cells);
  }
  return sunk;
}
export function shotIntel(battle: BattleshipPosition): ShotIntel {
  const shots = battle.shots[battle.turn];
  const sunk = sunkShipCells(shots);
  const attributed = new Set<string>();
  for (const cells of sunk.values())
    for (const cell of cells) attributed.add(cell);
  const targeted = new Set<string>();
  const misses = new Set<string>();
  const unresolved: string[] = [];
  for (const shot of shots) {
    targeted.add(shot.cell);
    if (shot.outcome === 'miss') misses.add(shot.cell);
    else if (!attributed.has(shot.cell)) unresolved.push(shot.cell);
  }
  return {
    legal: untargetedCells(battle),
    targeted,
    misses,
    attributed,
    unresolved,
    afloat: SHIPS.filter((ship) => !sunk.has(ship.id)),
  };
}
