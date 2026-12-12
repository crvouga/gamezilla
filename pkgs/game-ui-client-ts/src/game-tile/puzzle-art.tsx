import type { JSX } from '@solidjs/web';
import { createUniqueId, For, Show } from 'solid-js';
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

const slate = 'var(--ui-color-game-sokoban-canvas)';
const porcelain = 'var(--ui-color-game-sokoban-ink)';
const mint = 'var(--ui-color-game-sokoban-two)';
const amber = 'var(--ui-color-game-sokoban-one)';
const pine = 'var(--ui-color-game-sokoban-accent)';

/** All warehouse symbols share a 40-unit square, including the menu miniature. */
export function Porter(): JSX.Element {
  return (
    <g data-warehouse="porter" fill={porcelain}>
      <path d="M18 4h4v8h-4z" />
      <circle cx="20" cy="5" r="4" fill={amber} />
      <rect x="1" y="17" width="38" height="12" rx="4" fill={amber} />
      <path d="M9 31h9v5a3 3 0 0 1-3 3h-3a3 3 0 0 1-3-3zm13 0h9v5a3 3 0 0 1-3 3h-3a3 3 0 0 1-3-3z" />
      <rect x="5" y="10" width="30" height="24" rx="9" />
      <rect x="8" y="15" width="24" height="14" rx="6" fill={slate} />
      <path
        d="M15 21v3m10-3v3"
        stroke={mint}
        stroke-width="4"
        stroke-linecap="round"
      />
    </g>
  );
}

export function Freight(): JSX.Element {
  return (
    <g data-warehouse="freight">
      <rect
        x="1"
        y="1"
        width="38"
        height="38"
        rx="6"
        data-frame=""
        fill={amber}
      />
      <rect
        x="6"
        y="6"
        width="28"
        height="28"
        rx="2"
        fill={slate}
        data-panel=""
        fill-opacity=".52"
      />

      <path
        data-delivered=""
        display="none"
        d="m11 20 6 6 12-13"
        fill="none"
        stroke={mint}
        stroke-width="5"
        stroke-linecap="round"
        stroke-linejoin="round"
      />

      <path
        data-brace=""
        d="M6 6l28 28M6 34 34 6"
        stroke={pine}
        stroke-width="5"
      />
    </g>
  );
}

export function Dock(): JSX.Element {
  return (
    <g data-warehouse="dock" fill={mint}>
      <circle
        cx="20"
        cy="20"
        r="13"
        fill="none"
        stroke={mint}
        stroke-width="4"
        stroke-dasharray="14.42 6"
        transform="rotate(13 20 20)"
      />
      <path d="m20 14 6 6-6 6-6-6z" />
    </g>
  );
}

export function Crates(): JSX.Element {
  return (
    <>
      <IconFrame fill={gameColor('sokoban', 'floor-deep')} />
      <g fill={gameColor('sokoban', 'wall')}>
        <rect x="4" y="4" width="10" height="8" rx="2" />
        <rect x="15.5" y="4" width="9" height="8" rx="2" />
        <rect x="4" y="13.5" width="8" height="10" rx="2" />
      </g>
      <g transform="translate(24 1) scale(.38)">
        <Dock />
      </g>
      <g transform="translate(13 13) scale(.6)">
        <Freight />
      </g>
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

const COURT_MARKS = gameColor('pong', 'muted');

function Paddle(props: { y: number; x: number; fill: string }): JSX.Element {
  return (
    <rect
      x={props.x}
      y={props.y}
      width="5"
      height="13"
      rx="2"
      fill={props.fill}
      stroke={gameColor('pong', 'ink')}
      stroke-width=".7"
    />
  );
}

/** A violet court with dashed markings, a centre circle, two outlined paddles and the ball. */
export function CourtArtwork(): JSX.Element {
  return (
    <>
      <IconFrame fill={gameColor('pong', 'surface')} />
      <IconWell fill={gameColor('pong', 'canvas')} />
      <path
        d="M7 11V8h26v3M7 29v3h26v-3M20 8v24"
        fill="none"
        stroke={COURT_MARKS}
        stroke-opacity=".8"
        stroke-width=".6"
        stroke-dasharray="2 2"
      />
      <circle
        cx="20"
        cy="20"
        r="5"
        fill="none"
        stroke={COURT_MARKS}
        stroke-opacity=".8"
        stroke-width=".6"
      />
      <Paddle x={6} y={11} fill="var(--ui-color-player1)" />
      <Paddle x={29} y={17} fill="var(--ui-color-player2)" />
      <circle
        cx="24"
        cy="16"
        r="2.8"
        fill={gameColor('pong', 'ink')}
        stroke={gameColor('pong', 'canvas')}
        stroke-width=".8"
      />
      <IconRim />
    </>
  );
}

export const TRAIL_PALETTE = {
  deck: 'var(--ui-color-game-light-cycles-canvas)',
  rim: 'var(--ui-color-game-light-cycles-surface)',
  riders: [
    'var(--ui-color-game-light-cycles-accent)',
    'var(--ui-color-game-light-cycles-one)',
    'var(--ui-color-game-light-cycles-two)',
    'var(--ui-color-game-light-cycles-ink)',
  ],
} as const;

type Paint = { index: 0 | 1 | 2 | 3 };

/** Solid, slash, porthole and inset square. Every occupied cell has a continuous base. */
export function TrailPattern(
  props: Paint & { id: string; scale?: number }
): JSX.Element {
  return (
    <pattern
      id={props.id}
      data-rider={props.index}
      width="1"
      height="1"
      patternUnits="userSpaceOnUse"
      patternTransform={props.scale ? `scale(${props.scale})` : undefined}
    >
      <rect width="1" height="1" fill={TRAIL_PALETTE.riders[props.index]} />
      <g fill={TRAIL_PALETTE.deck} opacity=".66">
        <Show when={props.index === 1}>
          <path d="M0 .8L.8 0H1V.2L.2 1H0ZM0 0H.2L0 .2ZM1 1H.8L1 .8Z" />
        </Show>
        <Show when={props.index === 2}>
          <circle cx=".5" cy=".5" r=".29" />
        </Show>
        <Show when={props.index === 3}>
          <path d="M.18 .18H.82V.82H.18Z M.4 .4V.6H.6V.4Z" />
        </Show>
      </g>
    </pattern>
  );
}

/** Twin skids and swept nose, in cell units facing up. Leave the cockpit clear for a seat letter. */
export function CycleHull(props: Paint): JSX.Element {
  return (
    <g
      fill={TRAIL_PALETTE.riders[props.index]}
      stroke={TRAIL_PALETTE.deck}
      stroke-linejoin="round"
    >
      <path
        stroke-width=".16"
        d="M0 -1.6L.86 -.85V-.44L1.09 -.19V1.06H.58L.36 .79H-.36L-.58 1.06H-1.09V-.19L-.86 -.44V-.85Z"
      />
      <path
        fill="none"
        stroke-width=".15"
        d="M-.46 -.77L0 -1.19L.46 -.77M-.73 .36V1M.73 .36V1"
      />
    </g>
  );
}

/** A close pass. The two pilots turn in opposite directions on separate lanes. */
export function TrailIcon(): JSX.Element {
  const id = `trail-icon-${createUniqueId()}`;
  return (
    <>
      <defs>
        <TrailPattern id={id} index={1} scale={3.5} />
      </defs>
      <IconFrame fill={TRAIL_PALETTE.rim} />
      <IconWell fill={TRAIL_PALETTE.deck} />
      <g fill="none" stroke-width="3.6" stroke-linejoin="round">
        <path d="M7 32V15H23" stroke={TRAIL_PALETTE.riders[0]} />
        <path d="M33 8V25H17" stroke={`url(#${id})`} />
      </g>
      <g transform="translate(23 15) rotate(90) scale(4)">
        <CycleHull index={0} />
      </g>
      <g transform="translate(17 25) rotate(270) scale(4)">
        <CycleHull index={1} />
      </g>
    </>
  );
}
