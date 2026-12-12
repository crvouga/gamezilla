import {
  CELLS,
  cellLabel,
  type ShipId,
} from '@libs/battleship-shared-ts/battleship-board';
import {
  type Fleet,
  type PlacedShip,
  shipAt,
} from '@libs/battleship-shared-ts/battleship-fleet';
import { sunkShipCells } from '@libs/battleship-shared-ts/battleship-intel';
import type { Shot } from '@libs/battleship-shared-ts/battleship-position';
import { t } from '@lingui/core/macro';
import type { CellGridCell } from '@pkgs/game-board-ui-client-ts/cell-grid-board';
import { type Accessor, createMemo } from 'solid-js';
import { GLYPHS, shipName } from './battleship-copy';

import { hullEdges } from './battleship-fleet-art';

export type ShotGrid = {
  readonly shots: readonly Shot[];
  readonly interactive: boolean;
  readonly aiming: string | null;
  readonly queueing?: boolean | undefined;
};

function latest(shots: readonly Shot[]): ReadonlySet<string> {
  return new Set(
    shots.slice(-(shots.at(-1)?.roundSize ?? 1)).map((shot) => shot.cell)
  );
}
function withRecent(cell: CellGridCell, recent: boolean): CellGridCell {
  return recent
    ? { ...cell, emphasis: 'recent', label: t`${cell.label}, latest shot` }
    : cell;
}
function firedCell(
  shot: Shot,
  sunk: ShipId | undefined,
  label: string
): CellGridCell {
  const id = shot.cell;
  if (sunk !== undefined) {
    const name = shipName(sunk);
    return {
      id,
      glyph: GLYPHS.sunk,
      tone: 'critical',
      outlined: true,
      enabled: false,
      label: t`${label}: hit, sunk ${name}`,
    };
  }
  return shot.outcome === 'miss'
    ? {
        id,
        glyph: '○',
        tone: 'quiet',
        enabled: false,
        label: t`${label}: miss`,
      }
    : {
        id,
        glyph: GLYPHS.hit,
        tone: 'alert',
        enabled: false,
        label: t`${label}: hit`,
      };
}
function openCellLabel(label: string, grid: ShotGrid): string {
  if (!grid.interactive) return t`${label}: not fired at`;
  return grid.queueing === true
    ? t`Queue a shot at ${label}`
    : t`Fire at ${label}`;
}
function openCell(cell: string, grid: ShotGrid): CellGridCell {
  const label = cellLabel(cell);
  if (grid.aiming === cell)
    return {
      id: cell,
      glyph: GLYPHS.aiming,
      tone: 'open',
      emphasis: 'pending',
      enabled: false,
      label: t`${label}: fired, waiting for the result`,
    };
  return {
    id: cell,
    glyph: '',
    tone: 'open',
    enabled: grid.interactive,
    label: openCellLabel(label, grid),
  };
}
export function shotGridCells(grid: ShotGrid): readonly CellGridCell[] {
  const shots = new Map(grid.shots.map((shot) => [shot.cell, shot]));
  const sunk = sunkShipCells(grid.shots);
  const wrecks = new Map(
    [...sunk].flatMap(([ship, cells]) =>
      cells.map(
        (cell) => [cell, { ship, edges: hullEdges(cells, cell) }] as const
      )
    )
  );
  const recent = latest(grid.shots);
  return CELLS.map((cell) => {
    const shot = shots.get(cell);
    if (shot === undefined) return openCell(cell, grid);
    const wreck = wrecks.get(cell);
    return withRecent(
      { ...firedCell(shot, wreck?.ship, cellLabel(cell)), edges: wreck?.edges },
      recent.has(cell)
    );
  });
}
function ownShipCell(
  cell: string,
  ship: PlacedShip,
  hits: ReadonlySet<string>
): CellGridCell {
  const label = cellLabel(cell);
  const name = shipName(ship.ship);
  if (ship.cells.every((part) => hits.has(part)))
    return {
      id: cell,
      glyph: GLYPHS.sunk,
      tone: 'critical',
      outlined: true,
      enabled: false,
      label: t`${label}: your ${name}, sunk`,
    };
  if (hits.has(cell))
    return {
      id: cell,
      glyph: GLYPHS.hit,
      tone: 'alert',
      enabled: false,
      label: t`${label}: your ${name}, hit`,
    };
  return {
    id: cell,
    glyph: GLYPHS.ship,
    tone: 'occupied',
    enabled: false,
    label: t`${label}: your ${name}`,
  };
}
function ownWaterCell(cell: string, missed: boolean): CellGridCell {
  const label = cellLabel(cell);
  return missed
    ? {
        id: cell,
        glyph: '○',
        tone: 'quiet',
        enabled: false,
        label: t`${label}: open water, missed`,
      }
    : {
        id: cell,
        glyph: '',
        tone: 'open',
        enabled: false,
        label: t`${label}: open water`,
      };
}
export function fleetGridCells(
  fleet: Fleet,
  shots: readonly Shot[]
): readonly CellGridCell[] {
  const hits = new Set(
    shots.filter((shot) => shot.outcome !== 'miss').map((shot) => shot.cell)
  );
  const fired = new Set(shots.map((shot) => shot.cell));
  const recent = latest(shots);
  return CELLS.map((cell) => {
    const ship = shipAt(fleet, cell);
    const view =
      ship === null
        ? ownWaterCell(cell, fired.has(cell))
        : {
            ...ownShipCell(cell, ship, hits),
            edges: hullEdges(ship.cells, cell),
          };
    return withRecent(view, recent.has(cell));
  });
}

export function createShotGrid(
  read: Accessor<readonly CellGridCell[]>,
  animate: Accessor<boolean>
) {
  return createMemo<readonly CellGridCell[]>((previous) =>
    animate() ? markArrivingShot(previous, read()) : read()
  );
}

function markArrivingShot(
  before: readonly CellGridCell[] | undefined,
  cells: readonly CellGridCell[]
): readonly CellGridCell[] {
  if (!before) return cells;
  return cells.map((cell, index) => {
    if (cell.emphasis !== 'recent') return cell;
    const prior = before[index];
    if (
      prior?.id !== cell.id ||
      !(
        prior.arrivingShot ||
        prior.tone === 'open' ||
        prior.tone === 'occupied'
      )
    )
      return cell;
    return { ...cell, arrivingShot: true };
  });
}
