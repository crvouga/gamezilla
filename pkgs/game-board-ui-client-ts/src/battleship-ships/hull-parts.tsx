import type { JSX } from '@solidjs/web';
import { For } from 'solid-js';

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

export const HULL_COLORS = {
  ink: 'var(--ui-color-game-battleship-ink)',
  steel: 'var(--ui-color-game-battleship-muted)',
  surface: 'var(--ui-color-game-battleship-surface)',
  sea: 'var(--ui-color-game-battleship-canvas)',
  accent: 'var(--ui-color-game-battleship-accent)',
  hit: 'var(--ui-color-game-battleship-one)',
  ember: 'var(--ui-color-game-battleship-two)',
} as const;

export type ShipPaint = {
  readonly hull: string;
  readonly deck: string;
  readonly stroke: string;
  readonly detail: string;
  readonly mark: string;
  readonly dash: string | undefined;
  readonly opacity: number;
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
      opacity: 0.42,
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
  return {
    hull: HULL_COLORS.steel,
    deck: HULL_COLORS.surface,
    stroke: HULL_COLORS.ink,
    detail: HULL_COLORS.sea,
    mark: HULL_COLORS.ink,
    dash: undefined,
    opacity: 1,
  };
}

function barrelOffsets(barrels: number): readonly number[] {
  if (barrels === 3) return [-4.5, 0, 4.5];
  if (barrels === 2) return [-3, 3];
  return [0];
}

/** Render a multi-barrel deck turret SVG group for Battleship warship art. */
export function Turret(props: {
  readonly cx: number;
  readonly barrels: number;
  readonly facing: 1 | -1;
  readonly paint: ShipPaint;
}): JSX.Element {
  return (
    <g>
      <For each={barrelOffsets(props.barrels)}>
        {(dy) => (
          <line
            x1={props.cx}
            y1={50 + dy}
            x2={props.cx + props.facing * 24}
            y2={50 + dy}
            stroke={props.paint.stroke}
            stroke-width="2.6"
            stroke-linecap="round"
          />
        )}
      </For>
      <circle
        cx={props.cx}
        cy="50"
        r="10.5"
        fill={props.paint.hull}
        stroke={props.paint.detail}
        stroke-width="2.2"
      />
      <circle
        cx={props.cx}
        cy="50"
        r="4.2"
        fill={props.paint.detail}
        fill-opacity="0.55"
      />
    </g>
  );
}
