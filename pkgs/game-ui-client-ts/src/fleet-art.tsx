import type { JSX } from '@solidjs/web';

export const FLEET_COLORS = {
  ink: 'var(--ui-color-game-battleship-ink)',
  steel: 'var(--ui-color-game-battleship-muted)',
  surface: 'var(--ui-color-game-battleship-surface)',
  sea: 'var(--ui-color-game-battleship-canvas)',
  water: 'var(--ui-color-game-battleship-water-top)',
  accent: 'var(--ui-color-game-battleship-accent)',
  hit: 'var(--ui-color-game-battleship-one)',
  ember: 'var(--ui-color-game-battleship-two)',
} as const;

// Each square is 100 units. The bow points along the placement direction.
export const FLAGSHIP = {
  hull: 'M12 26 44 13H288Q344 13 390 50Q344 87 288 87H44L12 74Z',
  deck: 'M30 34 54 25H284Q326 25 364 50Q326 75 284 75H54L30 66Z',
  bridge: 'M142 30H220L242 50 220 70H142L128 50Z',
} as const;

export type FleetPaint = {
  readonly hull: string;
  readonly deck: string;
  readonly stroke: string;
  readonly detail: string;
  readonly mark: string;
  readonly dash: string | undefined;
  readonly opacity: number;
};

export const AFLOAT_PAINT: FleetPaint = {
  hull: FLEET_COLORS.steel,
  deck: FLEET_COLORS.surface,
  stroke: FLEET_COLORS.ink,
  detail: FLEET_COLORS.sea,
  mark: FLEET_COLORS.ember,
  dash: undefined,
  opacity: 1,
};

/** Shared by the chart, ship picker and miniature. */
export function Flagship(props: { readonly paint: FleetPaint }): JSX.Element {
  return (
    <g opacity={props.paint.opacity}>
      <path
        d={FLAGSHIP.hull}
        fill={props.paint.hull}
        stroke={props.paint.stroke}
        stroke-width="5"
        stroke-linejoin="round"
        stroke-dasharray={props.paint.dash}
      />
      <path d={FLAGSHIP.deck} fill={props.paint.deck} />
      <path d={FLAGSHIP.bridge} fill={props.paint.hull} />
      <path
        d="M156 39h26v22h-26zM194 39h18l11 11-11 11h-18z"
        fill={props.paint.detail}
      />
      <path
        d="M48 26h12v48H48zM70 26h7v48h-7zM310 35l20 15-20 15z"
        fill={props.paint.mark}
      />
      <path
        d="M100 36a14 14 0 1 0 .01 0M270 36a14 14 0 1 0 .01 0"
        fill={props.paint.hull}
      />
    </g>
  );
}
