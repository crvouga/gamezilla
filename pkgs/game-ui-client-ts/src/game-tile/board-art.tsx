import { COLOR_PALETTES } from '@pkgs/ui-root-shared-ts/color-palette';
import { CSS_VAR_COLORS } from '@pkgs/ui-root-shared-ts/css-vars';
import type { JSX } from '@solidjs/web';
import { createUniqueId, For, Show } from 'solid-js';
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

export const SCRIM = 'var(--ui-color-on-tint-scrim)';
export const HIGHLIGHT = 'var(--ui-color-highlight)';

export function gameColor(game: string, role: string): string {
  return `var(--ui-color-game-${game}-${role})`;
}

/** The rounded body every game icon shares: the board's own frame colour. */
export function IconFrame(props: { fill: string }): JSX.Element {
  return <rect width="40" height="40" rx="9" fill={props.fill} />;
}

/** The playing surface set inside the frame. */
export function IconWell(props: {
  fill: string;
  opacity?: number | undefined;
}): JSX.Element {
  return (
    <rect
      x="2.5"
      y="2.5"
      width="35"
      height="35"
      rx="6.5"
      fill={props.fill}
      fill-opacity={props.opacity}
    />
  );
}

/** The single light at the upper left, catching the frame's crown. */
export function IconRim(): JSX.Element {
  return (
    <path
      d="M.5 14V9.5A9 9 0 0 1 9.5 .5H26"
      fill="none"
      stroke={HIGHLIGHT}
      stroke-opacity=".16"
      stroke-width=".8"
      stroke-linecap="round"
    />
  );
}

/** A flat shape resting on a matching contact shadow one unit below it. */
export function Resting(props: {
  d: string;
  fill: string;
  stroke?: string | undefined;
  strokeOpacity?: number | undefined;
  strokeWidth?: number | undefined;
}): JSX.Element {
  return (
    <>
      <path
        d={props.d}
        fill={SCRIM}
        fill-opacity=".3"
        transform="translate(0 1)"
      />
      <path
        d={props.d}
        fill={props.fill}
        stroke={props.stroke}
        stroke-opacity={props.strokeOpacity}
        stroke-width={props.strokeWidth}
        stroke-linejoin="round"
      />
    </>
  );
}

export const figurePaper = COLOR_PALETTES.dark.boardCardFace;
export const figureInk = COLOR_PALETTES.dark.boardCardInk;
export const figureViewBox = '0 0 48 48';
export const figureStroke = 2;

export type Figure = { readonly body: string; readonly cuts: string };

export const crownedKing: Figure = {
  body: 'M21 4H27V9H32V14H27V19C36 11 45 20 39 28L34 34V37L37 40V42H11V40L14 37V34L9 28C3 20 12 11 21 19V14H16V9H21Z',
  cuts: 'M14 32Q24 29 34 32M15 37H33M24 20V26',
};

export const carvedKnight: Figure = {
  body: 'M10 42V38L13 35Q14 30 22 25L24 20L14 26L7 23L8 19L17 10L18 4L24 9L29 6L30 11Q39 16 36 35L38 39V42Z',
  cuts: 'M17 16L19 15M28 14Q35 20 33 31M14 36H34',
};

function MiniFigure(props: {
  figure: Figure;
  white: boolean;
  transform: string;
}): JSX.Element {
  return (
    <g
      transform={props.transform}
      stroke={props.white ? figureInk : figurePaper}
      stroke-width={figureStroke}
      stroke-linejoin="round"
      stroke-linecap="round"
    >
      <path
        d={props.figure.body}
        fill={props.white ? figurePaper : figureInk}
      />
      <path d={props.figure.cuts} fill="none" />
    </g>
  );
}

/** Two full-scale playing figures on a four-square crop. */
export function Checkered(): JSX.Element {
  const squares = createUniqueId();
  return (
    <>
      <defs>
        <pattern
          id={squares}
          x="2.5"
          y="2.5"
          width="17.5"
          height="17.5"
          patternUnits="userSpaceOnUse"
        >
          <rect width="8.75" height="8.75" fill={CSS_VAR_COLORS.boardLight} />
          <rect
            x="8.75"
            y="8.75"
            width="8.75"
            height="8.75"
            fill={CSS_VAR_COLORS.boardLight}
          />
        </pattern>
      </defs>
      <IconFrame fill={CSS_VAR_COLORS.boardDark} />
      <IconWell fill={CSS_VAR_COLORS.boardDark} />
      <IconWell fill={`url(#${squares})`} />
      <rect
        x="2.5"
        y="2.5"
        width="35"
        height="35"
        rx="6.5"
        fill="none"
        stroke={SCRIM}
        stroke-opacity=".3"
      />
      <MiniFigure
        figure={carvedKnight}
        white={false}
        transform="translate(12 1) scale(.63)"
      />
      <MiniFigure
        figure={crownedKing}
        white
        transform="translate(-1 8) scale(.66)"
      />
      <IconRim />
    </>
  );
}

export const rackPaint = {
  surface: 'var(--ui-color-game-connect-four-surface)',
  hole: 'var(--ui-color-game-connect-four-hole)',
  red: 'var(--ui-color-game-connect-four-one)',
  gold: 'var(--ui-color-game-connect-four-two)',
  circle: 'var(--ui-color-game-connect-four-on-one)',
  diamond: 'var(--ui-color-game-connect-four-on-two)',
};

/** A 40-unit stamp shared by the live rack and the miniature. */
export function DiscStamp(props: { side: number }): JSX.Element {
  return (
    <g fill={props.side === 1 ? rackPaint.circle : rackPaint.diamond}>
      <circle
        cx="20"
        cy="20"
        r="15"
        fill="none"
        stroke={props.side === 1 ? rackPaint.circle : rackPaint.diamond}
        stroke-opacity=".38"
        stroke-width="1.5"
      />
      <path
        d={
          props.side === 1
            ? 'M13 20a7 7 0 1 0 14 0a7 7 0 1 0-14 0'
            : 'M20 10 30 20 20 30 10 20Z'
        }
      />
    </g>
  );
}

const RACK = [
  [0, 1, 0],
  [1, 2, 0],
  [2, 1, 2],
] as const;

export function DiscsIcon(): JSX.Element {
  return (
    <>
      <IconFrame fill={rackPaint.surface} />
      {RACK.flatMap((row, y) =>
        row.map((side, x) => (
          <g transform={`translate(${3 + x * 12} ${3 + y * 12}) scale(.25)`}>
            <circle
              cx="20"
              cy="20"
              r="20"
              fill={
                side === 0
                  ? rackPaint.hole
                  : side === 1
                    ? rackPaint.red
                    : rackPaint.gold
              }
            />
            <Show when={side !== 0}>
              <DiscStamp side={side} />
            </Show>
          </g>
        ))
      )}
    </>
  );
}

/** Four chart squares across with the same flagship and marks as the live board. */
export function Fleet(): JSX.Element {
  return (
    <>
      <IconFrame fill={FLEET_COLORS.sea} />
      <IconWell fill={FLEET_COLORS.water} />
      <path
        d="M11.25 3v34M20 3v34M28.75 3v34M3 11.25h34M3 20h34M3 28.75h34"
        stroke={FLEET_COLORS.steel}
        stroke-opacity=".28"
        stroke-width=".5"
      />
      <g transform="translate(2.5 11.25) scale(.0875)">
        <Flagship paint={AFLOAT_PAINT} />
      </g>
      <circle
        cx="24.375"
        cy="15.625"
        r="3.7"
        fill={FLEET_COLORS.hit}
        stroke={FLEET_COLORS.sea}
      />
      <path
        d="m23 14.25 2.75 2.75m0-2.75L23 17"
        stroke={FLEET_COLORS.sea}
        stroke-width="1.4"
        stroke-linecap="round"
      />
      <circle
        cx="15.625"
        cy="24.375"
        r="1.75"
        fill="none"
        stroke={FLEET_COLORS.ink}
        stroke-width="1.25"
      />
    </>
  );
}

export const deck = {
  rail: 'var(--ui-color-game-hearts-canvas)',
  felt: 'var(--ui-color-game-hearts-surface)',
  trim: 'var(--ui-color-game-hearts-accent)',
  paper: 'var(--ui-color-board-card-face)',
  black: 'var(--ui-color-board-card-ink)',
  red: 'var(--ui-color-board-card-ink-red)',
} as const;

export const suits = {
  hearts: {
    symbol: '♥',
    ink: deck.red,
    path: 'M12 22C9 19 1 14 1 8A6 6 0 0 1 12 5A6 6 0 0 1 23 8C23 14 15 19 12 22Z',
  },
  spades: {
    symbol: '♠',
    ink: deck.black,
    path: 'M12 1C9 5 1 9 1 14A5.5 5.5 0 0 0 11 17Q11 20 7 23H17Q13 20 13 17A5.5 5.5 0 0 0 23 14C23 9 15 5 12 1Z',
  },
  clubs: {
    symbol: '♣',
    ink: deck.black,
    path: 'M8 10A5.5 5.5 0 1 1 16 10A5.5 5.5 0 1 1 13 17Q13 20 17 23H7Q11 20 11 17A5.5 5.5 0 1 1 8 10Z',
  },
  diamonds: {
    symbol: '♦',
    ink: deck.red,
    path: 'M12 0L22 12L12 24L2 12Z',
  },
} as const;
export type PlayingSuit = keyof typeof suits;

function PlayingCard(props: {
  transform: string;
  suit: PlayingSuit;
}): JSX.Element {
  const pip = () => suits[props.suit];
  return (
    <g transform={props.transform} fill={pip().ink}>
      <rect
        width="18"
        height="25"
        rx="2"
        fill={deck.paper}
        stroke={deck.rail}
        stroke-width=".6"
      />
      <path d={pip().path} transform="translate(3 7) scale(.5)" />
      <path d={pip().path} transform="translate(1.6 1.8) scale(.18)" />
      <path d={pip().path} transform="translate(16.4 23.2) scale(-.18)" />
    </g>
  );
}

/** The same paper and die-cut pips as the playable hand. */
export function Cards(): JSX.Element {
  return (
    <>
      <IconFrame fill={deck.rail} />
      <IconWell fill={deck.felt} />
      <PlayingCard transform="translate(5 9) rotate(-16 9 12)" suit="spades" />
      <PlayingCard transform="translate(17 6) rotate(13 9 12)" suit="hearts" />
    </>
  );
}

export const PATH_ART = {
  canvas: 'var(--ui-color-game-numberlink-canvas)',
  grid: 'var(--ui-color-game-numberlink-surface)',
  diameter: 74,
  width: 32,
  stitches: ['1 26', '16 16', '1 12 1 25', '24 14 1 14', 'none', '36 18'],
} as const;

export type PathTone =
  | 'red'
  | 'orange'
  | 'yellow'
  | 'green'
  | 'blue'
  | 'purple';

export function pathColor(tone: PathTone): string {
  return `var(--ui-color-path-${tone})`;
}

export function pathX(cell: number, columns: number): number {
  return ((cell % columns) + 0.5) * 100;
}

export function pathY(cell: number, columns: number): number {
  return (Math.floor(cell / columns) + 0.5) * 100;
}

export function pathPoints(cells: readonly number[], columns: number): string {
  return cells
    .map((cell) => `${pathX(cell, columns)},${pathY(cell, columns)}`)
    .join(' ');
}

const LINKS = [
  { label: '1', tone: 'orange', cells: [0, 3, 6, 7] },
  { label: '2', tone: 'purple', cells: [2, 1, 4, 5, 8] },
] as const;

export function Paths(): JSX.Element {
  return (
    <>
      <IconFrame fill={PATH_ART.canvas} />
      <g transform="translate(2 2) scale(.12)">
        <path
          d="M100 0v300M200 0v300M0 100h300M0 200h300"
          stroke={PATH_ART.grid}
          stroke-width="3"
        />
        <For each={LINKS}>
          {({ tone, cells, label }) => (
            <g fill={pathColor(tone)}>
              <polyline
                points={pathPoints(cells, 3)}
                fill="none"
                stroke={pathColor(tone)}
                stroke-width={PATH_ART.width}
                stroke-linejoin="round"
              />
              <For each={[cells[0], ...cells.slice(-1)]}>
                {(cell) => (
                  <g
                    transform={`translate(${pathX(cell, 3)} ${pathY(cell, 3)})`}
                  >
                    <circle r={PATH_ART.diameter / 2} />
                    <path
                      data-digit={label}
                      d={
                        label === '1'
                          ? 'M-8 -8L2 -15V15M-7 15H11'
                          : 'M-10 -8C-9 -19 11 -19 10 -7C10 0 -2 5 -10 15H11'
                      }
                      fill="none"
                      stroke={PATH_ART.canvas}
                      stroke-width="8"
                      stroke-linecap="round"
                      stroke-linejoin="round"
                    />
                  </g>
                )}
              </For>
            </g>
          )}
        </For>
      </g>
    </>
  );
}
