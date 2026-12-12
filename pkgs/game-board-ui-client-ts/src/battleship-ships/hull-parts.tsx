import {
  AFLOAT_PAINT,
  FLEET_COLORS as HULL_COLORS,
  type FleetPaint as ShipPaint,
} from '@pkgs/game-ui-client-ts/game-tile/board-art';

export type { ShipPaint };

export type BattleshipShipClass =
  | 'carrier'
  | 'battleship'
  | 'cruiser'
  | 'submarine'
  | 'destroyer';

export type WarshipState = 'afloat' | 'sunk' | 'preview' | 'refused';

export const SHIP_LENGTHS: Readonly<Record<BattleshipShipClass, number>> = {
  carrier: 5,
  battleship: 4,
  cruiser: 3,
  submarine: 3,
  destroyer: 2,
};

export function paintFor(state: WarshipState): ShipPaint {
  if (state === 'preview') {
    return {
      hull: HULL_COLORS.accent,
      deck: HULL_COLORS.sea,
      stroke: HULL_COLORS.ink,
      detail: HULL_COLORS.ink,
      mark: HULL_COLORS.ink,
      dash: '10 6',
      opacity: 0.82,
    };
  }
  if (state === 'refused') {
    return {
      hull: HULL_COLORS.hit,
      deck: HULL_COLORS.sea,
      stroke: HULL_COLORS.ink,
      detail: HULL_COLORS.ember,
      mark: HULL_COLORS.ink,
      dash: '8 5',
      opacity: 0.54,
    };
  }
  if (state === 'sunk') {
    return {
      hull: HULL_COLORS.sea,
      deck: HULL_COLORS.sea,
      stroke: HULL_COLORS.hit,
      detail: HULL_COLORS.hit,
      mark: HULL_COLORS.ember,
      dash: undefined,
      opacity: 0.86,
    };
  }
  return AFLOAT_PAINT;
}
