import type { AvatarSeatColor } from '@pkgs/ui-root-client-ts/avatar';
import type { JSX } from '@solidjs/web';
import { createUniqueId, For } from 'solid-js';
import { gameColor, IconFrame, IconRim, IconWell, SCRIM } from './board-art';

const TRACK = [0, 1, 2] as const;
const TIMBER = gameColor('quoridor', 'timber');
const SAND = gameColor('quoridor', 'surface');

function Pawn(props: { transform: string; fill: string }): JSX.Element {
  return (
    <g transform={props.transform} fill={props.fill}>
      <ellipse cy="5.2" rx="5" ry="1.8" fill={SCRIM} fill-opacity=".3" />
      <path d="M-4 5q3-1.5 2.4-6.5h3.2Q1 3.5 4 5z" />
      <circle cy="-4" r="3.4" />
    </g>
  );
}

function Barriers(): JSX.Element {
  return (
    <>
      <rect
        x="3.2"
        y="14"
        width="22"
        height="3"
        rx="1"
        fill={SCRIM}
        fill-opacity=".3"
      />
      <rect
        x="24.8"
        y="15.8"
        width="3"
        height="22"
        rx="1"
        fill={SCRIM}
        fill-opacity=".3"
      />
      <rect x="3.2" y="13.2" width="22" height="3" rx="1" fill={TIMBER} />
      <rect x="24" y="14.2" width="3" height="22.4" rx="1" fill={TIMBER} />
      <path
        d="M4 13.8h20.5M24.6 15v20"
        stroke={SAND}
        stroke-opacity=".35"
        stroke-width=".5"
        stroke-linecap="round"
      />
    </>
  );
}

/** Sand squares in a timber frame with two timber barriers and a red and a green pawn. */
export function Walls(): JSX.Element {
  return (
    <>
      <IconFrame fill={TIMBER} />
      <IconWell fill={gameColor('quoridor', 'canvas')} opacity={0.85} />
      {TRACK.flatMap((row) =>
        TRACK.map((col) => (
          <rect
            x={4 + col * 11}
            y={4 + row * 11}
            width="10"
            height="10"
            rx="1.6"
            fill={SAND}
          />
        ))
      )}
      <Barriers />
      <Pawn
        transform="translate(9 30.5) scale(.8)"
        fill={gameColor('quoridor', 'one')}
      />
      <Pawn
        transform="translate(31 10) scale(.8)"
        fill={gameColor('quoridor', 'two')}
      />
      <IconRim />
    </>
  );
}

const SOKOBAN_WALLS = [
  { x: 3, y: 3, width: 10, height: 7 },
  { x: 15, y: 3, width: 11, height: 7 },
  { x: 28, y: 3, width: 9, height: 7 },
  { x: 3, y: 12, width: 7, height: 10 },
] as const;
const CRATE_AMBER = gameColor('sokoban', 'one');
const CRATE_STRAP = gameColor('sokoban', 'accent');

function Crate(): JSX.Element {
  return (
    <>
      <path
        d="m10 18 9-7 13 7v17H10z"
        fill={SCRIM}
        fill-opacity=".35"
        transform="translate(1 1)"
      />
      <path d="m10 18 7-7h14l-7 7z" fill={CRATE_STRAP} />
      <path d="m24 18 7-7v17l-7 7z" fill={CRATE_AMBER} />
      <path d="m24 18 7-7v17l-7 7z" fill={SCRIM} fill-opacity=".25" />
      <rect x="10" y="18" width="14" height="17" rx="1" fill={CRATE_AMBER} />
      <path d="m12 32 10-12" stroke={CRATE_STRAP} stroke-width="2.6" />
      <path
        d="M11 34V19h12"
        fill="none"
        stroke={gameColor('sokoban', 'ink')}
        stroke-opacity=".5"
        stroke-width=".5"
      />
    </>
  );
}

/** An amber beveled crate on a slate floor beside raised masonry and a dashed mint goal. */
export function Crates(): JSX.Element {
  return (
    <>
      <IconFrame fill={gameColor('sokoban', 'floor-deep')} />
      <path
        d="M0 13h40M0 26h40M13 0v40M26 0v40"
        stroke={gameColor('sokoban', 'canvas')}
        stroke-width=".5"
      />
      <g fill={gameColor('sokoban', 'wall')}>
        <For each={SOKOBAN_WALLS}>{(wall) => <rect {...wall} rx="1" />}</For>
      </g>
      <rect
        x="27"
        y="27"
        width="10"
        height="10"
        rx="2"
        fill="none"
        stroke={gameColor('sokoban', 'two')}
        stroke-dasharray="2 1"
      />
      <circle cx="32" cy="32" r="2" fill={gameColor('sokoban', 'two')} />
      <Crate />
      <IconRim />
    </>
  );
}

const SLATE = gameColor('numberlink', 'surface');
const SOCKET_FLOOR = gameColor('numberlink', 'canvas');

function Cable(props: {
  route: string;
  color: string;
  ends: readonly (readonly [number, number])[];
}): JSX.Element {
  return (
    <g fill="none" stroke-linecap="round" stroke-linejoin="round">
      <path
        d={props.route}
        stroke={SCRIM}
        stroke-opacity=".35"
        stroke-width="6"
        transform="translate(0 1)"
      />
      <path d={props.route} stroke={props.color} stroke-width="4" />
      <For each={props.ends}>
        {([x, y]) => (
          <>
            <circle
              cx={x}
              cy={y}
              r="3.8"
              fill={SOCKET_FLOOR}
              stroke={props.color}
              stroke-width="1.5"
            />
            <circle cx={x} cy={y} r="1.7" fill={props.color} stroke="none" />
          </>
        )}
      </For>
    </g>
  );
}

/** Orange and purple cables routed between their sockets across the plum slate grid. */
export function Paths(): JSX.Element {
  return (
    <>
      <IconFrame fill={SLATE} />
      <IconWell fill={SOCKET_FLOOR} />
      <path
        d="M14 3v34M25 3v34M3 14h34M3 25h34"
        stroke={SLATE}
        stroke-width=".6"
      />
      <Cable
        route="M9 9v22h11"
        color="var(--ui-color-path-orange)"
        ends={[
          [9, 9],
          [20, 31],
        ]}
      />
      <Cable
        route="M31 9H20v11h11v11"
        color="var(--ui-color-path-purple)"
        ends={[
          [31, 9],
          [31, 31],
        ]}
      />
      <IconRim />
    </>
  );
}

const TRAY = gameColor('word-tiles', 'canvas');

function LetterTile(props: {
  transform: string;
  letter: string;
  points: string;
}): JSX.Element {
  return (
    <g transform={props.transform}>
      <rect
        y="2"
        width="17"
        height="18"
        rx="3"
        fill={SCRIM}
        fill-opacity=".3"
      />
      <rect
        y="1.2"
        width="17"
        height="18"
        rx="3"
        fill={gameColor('word-tiles', 'accent')}
      />
      <rect
        width="17"
        height="17.2"
        rx="3"
        fill={gameColor('word-tiles', 'tile')}
      />
      <text
        x="8"
        y="13.6"
        font-size="13"
        text-anchor="middle"
        font-weight="700"
        font-family="var(--ui-text-label-family)"
        fill="var(--ui-color-board-card-ink)"
      >
        {props.letter}
      </text>
      <text
        x="12.6"
        y="15.4"
        font-size="4"
        font-weight="700"
        font-family="var(--ui-text-label-family)"
        fill="var(--ui-color-board-card-ink)"
      >
        {props.points}
      </text>
    </g>
  );
}

/** Two cream letter tiles on the garden-green tray, beside its coral and blue bonus squares. */
export function Letters(): JSX.Element {
  return (
    <>
      <IconFrame fill={TRAY} />
      <IconWell fill={SCRIM} opacity={0.22} />
      <path
        d="M3 14h34M3 25h34M14 3v34M25 3v34"
        stroke={gameColor('word-tiles', 'muted')}
        stroke-opacity=".28"
        stroke-width=".5"
      />
      <rect
        x="4"
        y="4"
        width="9"
        height="9"
        rx="1.2"
        fill={gameColor('word-tiles', 'one')}
      />
      <rect
        x="27"
        y="27"
        width="9"
        height="9"
        rx="1.2"
        fill={gameColor('word-tiles', 'two')}
      />
      <LetterTile
        transform="translate(5 13) rotate(-9 9 10)"
        letter="A"
        points="1"
      />
      <LetterTile
        transform="translate(18 6) rotate(8 9 10)"
        letter="Z"
        points="10"
      />
      <IconRim />
    </>
  );
}

const courtRail =
  'M0 0H256L248 12H0ZM0 400H200L208 388H0ZM267 0H278L270 12H259ZM211 400H222L230 388H219Z';
const canvas = 'var(--ui-color-game-pong-canvas)';
const ink = 'var(--ui-color-game-pong-ink)';
const muted = 'var(--ui-color-game-pong-muted)';
const surface = 'var(--ui-color-game-pong-surface)';

function paddleTone(color: AvatarSeatColor | undefined): string {
  if (!color) return ink;
  return `var(--ui-color-${color})`;
}

/** Keep the rally and square crop on the same centre line. */
export function CourtLines(props: { miniature?: boolean }): JSX.Element {
  const short = () => props.miniature;
  return (
    <svg
      width="100%"
      height="100%"
      viewBox={short() ? '100 0 400 400' : '0 0 600 400'}
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <path fill={canvas} d="M0 0H600V400H0Z" />
      <path
        fill={surface}
        opacity=".42"
        d="M0 0H160L80 400H0ZM600 400H440L520 0H600Z"
      />
      <path
        stroke={muted}
        opacity=".48"
        stroke-width={short() ? 8 : 3}
        stroke-dasharray={short() ? '20 16' : '10 9'}
        d="M300 0V140M300 260V400"
      />
      <circle
        cx="300"
        cy="200"
        r="60"
        fill="none"
        stroke={surface}
        stroke-width={short() ? 9 : 3}
      />
      <path fill={surface} d="M268 200L292 182V218ZM332 200L308 182V218Z" />
      <g transform={short() ? 'translate(0 22) scale(1 .89)' : undefined}>
        <path fill={paddleTone('player1')} d={courtRail} />
        <path
          fill={paddleTone('player2')}
          transform="rotate(180 300 200)"
          d={courtRail}
        />
      </g>
    </svg>
  );
}

export function CourtPaddle(props: {
  x: number;
  y: number;
  width: number;
  height: number;
  color?: AvatarSeatColor | undefined;
  class?: string | undefined;
  side?: string | undefined;
  controlled?: boolean | undefined;
  testId?: string | undefined;
}): JSX.Element {
  return (
    <rect
      class={props.class}
      data-side={props.side}
      data-color={props.color}
      data-testid={props.testId}
      data-controlled={props.controlled?.toString()}
      x={props.x - props.width / 2}
      y={props.y - props.height / 2}
      width={props.width}
      height={props.height}
      rx={props.width / 2}
      fill={paddleTone(props.color)}
      stroke={ink}
      stroke-width="1"
    />
  );
}

export function CourtBall(props: {
  x: number;
  y: number;
  radius: number;
  size?: number | undefined;
  testId?: string | undefined;
}): JSX.Element {
  return (
    <circle
      data-testid={props.testId}
      data-ball-x={props.x}
      data-ball-y={props.y}
      data-ball-size={props.size}
      cx={props.x}
      cy={props.y}
      r={props.radius}
      fill={ink}
      stroke={canvas}
      stroke-width={props.radius / 3}
      paint-order="stroke fill"
    />
  );
}

export function CourtArtwork(): JSX.Element {
  return (
    <g data-game-surface="pong">
      <CourtLines miniature />
      <CourtPaddle x={7} y={15} width={5} height={17} color="player1" />
      <CourtPaddle x={33} y={25} width={5} height={17} color="player2" />
      <CourtBall x={24} y={13} radius={3.4} />
    </g>
  );
}

const ARENA = 'var(--ui-color-game-light-cycles-canvas)';
const COMET = 'var(--ui-color-game-light-cycles-accent)';
const EMBER = 'var(--ui-color-game-light-cycles-one)';
const CYCLE = 'M0 -4L2.7 -1V2.4H-2.7V-1Z';

function CycleIcon(props: { transform: string; fill: string }): JSX.Element {
  return (
    <g transform={props.transform}>
      <path
        d={CYCLE}
        fill={props.fill}
        stroke={ARENA}
        stroke-width=".9"
        stroke-linejoin="round"
      />
      <path
        d="M-1 -.5L0 -1.5L1 -.5"
        fill="none"
        stroke={ARENA}
        stroke-width=".8"
        stroke-linecap="round"
      />
    </g>
  );
}

/** Two cycles turning across the dark cyan arena, one trail solid and one striped, composed for an app icon. */
export function TrailIcon(): JSX.Element {
  const id = `trail-icon-${createUniqueId()}`;
  return (
    <>
      <defs>
        <pattern
          id={`${id}-grid`}
          width="4"
          height="4"
          x="2.5"
          y="2.5"
          patternUnits="userSpaceOnUse"
        >
          <path
            d="M0 4V0H4"
            fill="none"
            stroke="var(--ui-color-game-light-cycles-surface)"
            stroke-width=".25"
          />
        </pattern>
        <pattern
          id={`${id}-stripe`}
          width="3"
          height="3"
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(45)"
        >
          <rect width="3" height="3" fill={EMBER} />
          <path
            d="M0 0V3"
            stroke={ARENA}
            stroke-width=".9"
            stroke-opacity=".6"
          />
        </pattern>
      </defs>
      <IconFrame fill="var(--ui-color-game-light-cycles-surface)" />
      <IconWell fill={ARENA} />
      <IconWell fill={`url(#${id}-grid)`} />
      <g fill="none" stroke-linejoin="round" stroke-linecap="square">
        <path
          d="M9 31V18H19V10M31 8V24H25V31"
          stroke={SCRIM}
          stroke-opacity=".4"
          stroke-width="4"
        />
        <path d="M9 30V17H19V9" stroke={COMET} stroke-width="3" />
        <path
          d="M31 9V23H25V30"
          stroke={`url(#${id}-stripe)`}
          stroke-width="3"
        />
      </g>
      <CycleIcon transform="translate(19 9)" fill={COMET} />
      <CycleIcon transform="translate(25 30) rotate(180)" fill={EMBER} />
      <IconRim />
    </>
  );
}
