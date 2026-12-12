import {
  SHIPS,
  type ShipId,
} from '@libs/battleship-shared-ts/battleship-board';
import type {
  Fleet,
  PlacedShip,
} from '@libs/battleship-shared-ts/battleship-fleet';
import { sunkShipCells } from '@libs/battleship-shared-ts/battleship-intel';
import type { Shot } from '@libs/battleship-shared-ts/battleship-position';
import { t } from '@lingui/core/macro';
import type { FleetRosterShip } from '@pkgs/game-board-ui-client-ts/battleship-fleet-roster';
import type { BattleshipShipOverlayItem } from '@pkgs/game-board-ui-client-ts/battleship-ships';
import type { CellGridEdge } from '@pkgs/game-board-ui-client-ts/cell-grid-board';
import { shipName } from './battleship-copy';
import type { Draft, PlacementPreview } from './battleship-draft';

export function hullEdges(
  cells: readonly string[],
  cell: string
): readonly CellGridEdge[] {
  const across = cells[0]?.slice(1) === cells.at(-1)?.slice(1);
  const edges: CellGridEdge[] = across ? ['top', 'bottom'] : ['left', 'right'];
  if (cell === cells[0]) edges.push(across ? 'left' : 'top');
  if (cell === cells.at(-1)) edges.push(across ? 'right' : 'bottom');
  return edges;
}

function parseCellCoords(cell: string): {
  readonly col: number;
  readonly row: number;
} {
  return {
    col: cell.toLowerCase().charCodeAt(0) - 'a'.charCodeAt(0),
    row: Number(cell.slice(1)) - 1,
  };
}

function shipOverlayFromPlaced(
  ship: PlacedShip,
  state: BattleshipShipOverlayItem['state'],
  selected = false
): BattleshipShipOverlayItem {
  const bow = parseCellCoords(ship.bow);
  return {
    ship: ship.ship,
    col: bow.col,
    row: bow.row,
    length: ship.length,
    orientation: ship.orientation,
    state,
    selected,
  };
}

export function ownShipOverlays(
  fleet: Fleet | null,
  shots: readonly Shot[]
): readonly BattleshipShipOverlayItem[] {
  if (fleet === null) return [];
  const hits = new Set(
    shots.filter((shot) => shot.outcome !== 'miss').map((shot) => shot.cell)
  );
  return fleet.map((ship) => {
    const sunk = ship.cells.every((cell) => hits.has(cell));
    return shipOverlayFromPlaced(ship, sunk ? 'sunk' : 'afloat');
  });
}

export function sunkTargetShipOverlays(
  shots: readonly Shot[]
): readonly BattleshipShipOverlayItem[] {
  const sunk = sunkShipCells(shots);
  const overlays: BattleshipShipOverlayItem[] = [];
  for (const [ship, cells] of sunk) {
    const sorted = [...cells]
      .map((cell) => parseCellCoords(cell))
      .sort((a, b) => (a.row !== b.row ? a.row - b.row : a.col - b.col));
    const first = sorted[0];
    const last = sorted.at(-1);
    if (first === undefined || last === undefined) continue;
    const orientation = first.row === last.row ? 'h' : 'v';
    overlays.push({
      ship,
      col: first.col,
      row: first.row,
      length: sorted.length,
      orientation,
      state: 'sunk',
    });
  }
  return overlays;
}

export function draftShipOverlays(
  draft: Draft,
  selected: ShipId | null,
  testId?: string
): readonly BattleshipShipOverlayItem[] {
  const placed: BattleshipShipOverlayItem[] = [];
  for (const ship of draft.values()) {
    placed.push({
      ...shipOverlayFromPlaced(ship, 'afloat', ship.ship === selected),
      bow: ship.bow,
      testId: testId ? `${testId}-ship-${ship.ship}` : undefined,
    });
  }
  return placed;
}

export function withPlacementPreview(
  placed: readonly BattleshipShipOverlayItem[],
  preview: PlacementPreview | null
): readonly BattleshipShipOverlayItem[] {
  const first = preview?.cells[0];
  if (!first || !preview.ship || !preview.orientation) return placed;
  const origin = parseCellCoords(first);
  return [
    ...placed,
    {
      ship: preview.ship,
      col: origin.col,
      row: origin.row,
      length: preview.cells.length,
      orientation: preview.orientation,
      state: preview.valid ? 'preview' : 'refused',
    },
  ];
}

export function ownFleetRoster(
  fleet: Fleet,
  shots: readonly Shot[]
): readonly FleetRosterShip[] {
  const hits = new Set(
    shots.filter((shot) => shot.outcome !== 'miss').map((shot) => shot.cell)
  );
  return SHIPS.map(({ id, length }) => {
    const placed = fleet.find((ship) => ship.ship === id);
    const hitCount = placed
      ? placed.cells.filter((cell) => hits.has(cell)).length
      : 0;
    return {
      id,
      name: shipName(id),
      length,
      hits: hitCount,
      sunk: hitCount >= length,
    };
  });
}

export function enemyFleetRoster(
  shots: readonly Shot[]
): readonly FleetRosterShip[] {
  const sunk = sunkShipCells(shots);
  return SHIPS.map(({ id, length }) => {
    const isSunk = sunk.has(id);
    return {
      id,
      name: shipName(id),
      length,
      hits: isSunk ? length : 0,
      sunk: isSunk,
    };
  });
}

export function fleetSummaryLabel(ships: readonly FleetRosterShip[]): string {
  const afloat = ships.filter((ship) => !ship.sunk).length;
  const total = ships.length;
  return t`${afloat}/${total} afloat`;
}
