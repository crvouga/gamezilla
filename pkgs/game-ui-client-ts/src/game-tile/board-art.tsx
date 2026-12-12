import { SvgFinish } from '@pkgs/ui-root-client-ts/create-icon';
import { COLOR_PALETTES } from '@pkgs/ui-root-shared-ts/color-palette';
import { CSS_VAR_COLORS } from '@pkgs/ui-root-shared-ts/css-vars';
import type { JSX } from '@solidjs/web';
import { createUniqueId, Show } from 'solid-js';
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

const COLUMNS = [0, 1, 2, 3] as const;
const ROWS = [0, 1, 2, 3] as const;

function discIsPlaced(row: number, column: number): boolean {
  return row >= 2 || (row === 1 && column === 2);
}

function discIsFirstPlayers(row: number, column: number): boolean {
  return row === 3 || column === 2;
}

function Socket(props: { row: number; column: number }): JSX.Element {
  const cx = () => 7.25 + props.column * 8.5;
  const cy = () => 7.25 + props.row * 8.5;
  return (
    <>
      <circle
        cx={cx()}
        cy={cy()}
        r="3.5"
        fill={gameColor('connect-four', 'canvas')}
      />
      <Show when={discIsPlaced(props.row, props.column)}>
        <circle
          cx={cx()}
          cy={cy()}
          r="3.5"
          fill={gameColor(
            'connect-four',
            discIsFirstPlayers(props.row, props.column) ? 'one' : 'two'
          )}
        />
        <circle
          cx={cx()}
          cy={cy()}
          r="2.2"
          fill="none"
          stroke={SCRIM}
          stroke-opacity=".22"
          stroke-width=".6"
        />
      </Show>
    </>
  );
}

/** A cobalt rack with matte red and gold discs seated in dark sockets, like the board. */
export function DiscsIcon(): JSX.Element {
  return (
    <>
      <IconFrame fill={gameColor('connect-four', 'surface')} />
      <IconWell fill={gameColor('connect-four', 'canvas')} opacity={0.55} />
      {ROWS.flatMap((row) =>
        COLUMNS.map((column) => <Socket row={row} column={column} />)
      )}
      <IconRim />
    </>
  );
}

const HULL =
  'M5.5 11.6H28Q34.6 11.6 36 15.6Q34.6 19.6 28 19.6H5.5Q4 19.6 4 18.1V13.1Q4 11.6 5.5 11.6Z';
const STEEL = gameColor('battleship', 'muted');
const SEA_FLOOR = gameColor('battleship', 'canvas');

function Turret(props: { x: number }): JSX.Element {
  return (
    <circle
      cx={props.x}
      cy="15.6"
      r="1.9"
      fill={STEEL}
      stroke={SEA_FLOOR}
      stroke-opacity=".6"
      stroke-width=".6"
    />
  );
}

function Peg(props: { x: number; y: number; fill: string }): JSX.Element {
  return (
    <>
      <circle
        cx={props.x}
        cy={props.y + 0.8}
        r="3"
        fill={SCRIM}
        fill-opacity=".35"
      />
      <circle cx={props.x} cy={props.y} r="3" fill={props.fill} />
      <circle
        cx={props.x}
        cy={props.y}
        r="1.2"
        fill={SCRIM}
        fill-opacity=".2"
      />
    </>
  );
}

/** A warship on the navy sea chart with a red hit peg on it and a white miss in the water. */
export function Fleet(): JSX.Element {
  const water = createUniqueId();
  return (
    <>
      <defs>
        <SvgFinish
          id={water}
          tone={SEA_FLOOR}
          shape={{ kind: 'linear', x2: '0', y2: '1' }}
          stops={[
            { at: 0, role: 'lit', color: gameColor('battleship', 'water-top') },
            { at: 1, role: 'tone' },
          ]}
        />
      </defs>
      <IconFrame fill={gameColor('battleship', 'surface')} />
      <IconWell fill={`url(#${water})`} />
      <path
        d="M11.25 3v34M20 3v34M28.75 3v34M3 11.25h34M3 20h34M3 28.75h34"
        stroke={STEEL}
        stroke-opacity=".28"
        stroke-width=".5"
      />
      <Resting d={HULL} fill={STEEL} />
      <rect
        x="6"
        y="13.4"
        width="25"
        height="4.4"
        rx="2.2"
        fill={SEA_FLOOR}
        fill-opacity=".4"
      />
      <Turret x={10} />
      <Turret x={15} />
      <rect
        x="19"
        y="14"
        width="5"
        height="3.2"
        rx=".8"
        fill={STEEL}
        stroke={SEA_FLOOR}
        stroke-opacity=".6"
        stroke-width=".6"
      />
      <Peg x={28.5} y={15.6} fill={gameColor('battleship', 'one')} />
      <Peg x={24.4} y={29.8} fill={gameColor('battleship', 'ink')} />
      <IconRim />
    </>
  );
}

const SPADE =
  'M0-6C3-3 6-1 6 2A3 3 0 0 1 1 3.5Q1 5 2.5 6.5H-2.5Q-1 5-1 3.5A3 3 0 0 1-6 2C-6-1-3-3 0-6Z';
const HEART =
  'M0 5.5C-7 .5-6.5-4.5-3.2-4.5-1.5-4.5-.5-3.5 0-2.5.5-3.5 1.5-4.5 3.2-4.5 6.5-4.5 7 .5 0 5.5Z';

function PlayingCard(props: {
  transform: string;
  suit: string;
  ink: string;
}): JSX.Element {
  return (
    <g transform={props.transform}>
      <rect
        y="1"
        width="17"
        height="24"
        rx="2.4"
        fill={SCRIM}
        fill-opacity=".3"
      />
      <rect
        width="17"
        height="24"
        rx="2.4"
        fill="var(--ui-color-board-card-face)"
      />
      <path
        d={props.suit}
        transform="translate(8.5 13.5) scale(.95)"
        fill={props.ink}
      />
      <path
        d={props.suit}
        transform="translate(3.6 4.6) scale(.34)"
        fill={props.ink}
      />
    </g>
  );
}

/** A black spade and a red heart fanned on the Hearts felt. */
export function Cards(): JSX.Element {
  return (
    <>
      <IconFrame fill={gameColor('hearts', 'canvas')} />
      <IconWell fill={gameColor('hearts', 'surface')} />
      <PlayingCard
        transform="translate(5 8) rotate(-12 8.5 12)"
        suit={SPADE}
        ink="var(--ui-color-board-card-ink)"
      />
      <PlayingCard
        transform="translate(18 8) rotate(10 8.5 12)"
        suit={HEART}
        ink="var(--ui-color-board-card-ink-red)"
      />
      <IconRim />
    </>
  );
}
