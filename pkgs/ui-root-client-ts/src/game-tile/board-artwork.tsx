/** @jsxImportSource @solidjs/web */
import type { JSX } from '@solidjs/web';
import { createUniqueId, Show } from 'solid-js';
import styles from './board-artwork.module.css';
import tileStyles from './game-tile.module.css';

/** Amber cargo on a slate loading bay, with the board's raised masonry. */
export function Crates(): JSX.Element {
  return (
    <g class={styles['sokobanWarehouse']}>
      <path class={styles['sokobanFloor']} d="M0 0h40v40H0z" />
      <path
        class={styles['sokobanJoints']}
        d="M0 13h40M0 26h40M13 0v40M26 0v40"
      />
      <g class={styles['sokobanMasonry']}>
        <rect x="2" y="2" width="11" height="7" rx="1" />
        <rect x="15" y="2" width="11" height="7" rx="1" />
        <rect x="28" y="2" width="10" height="7" rx="1" />
        <rect x="2" y="11" width="7" height="11" rx="1" />
      </g>
      <path
        class={styles['sokobanCrown']}
        d="M3 8V3h9m4 5V3h9m4 5V3h8M3 21v-9h5"
      />
      <rect
        class={styles['sokobanGoal']}
        x="27"
        y="27"
        width="10"
        height="10"
        rx="2"
      />
      <circle class={styles['sokobanGoalDot']} cx="32" cy="32" r="2" />
      <path class={styles['sokobanShadow']} d="m10 18 9-7 13 7v17H10z" />
      <path class={styles['sokobanTop']} d="m10 18 7-7h14l-7 7z" />
      <path class={styles['sokobanSide']} d="m24 18 7-7v17l-7 7z" />
      <rect
        class={styles['sokobanCargo']}
        x="10"
        y="18"
        width="14"
        height="17"
        rx="1"
      />
      <path class={styles['sokobanGrain']} d="M12 24h10m-10 5h10m-3-16h9" />
      <path class={styles['sokobanBrace']} d="m12 32 10-12" />
      <path class={styles['sokobanEdge']} d="M11 34V19h12m-12-1 6-6h13" />
      <g class={styles['sokobanNails']}>
        <circle cx="13" cy="31" r=".8" />
        <circle cx="21" cy="22" r=".8" />
      </g>
    </g>
  );
}

export function CourtArtwork(): JSX.Element {
  const id = createUniqueId();
  return (
    <>
      <CourtPaints id={id} />
      <rect width="40" height="40" rx="9" fill={`url(#${id}-shell)`} />
      <rect
        x="3"
        y="4"
        width="34"
        height="33"
        rx="6"
        fill="var(--ui-color-game-pong-canvas)"
      />
      <rect
        x="4"
        y="5"
        width="32"
        height="30"
        rx="5"
        fill={`url(#${id}-bed)`}
      />
      <path
        d="M7 12V9H33V12 M7 28V32H33V28 M20 8V32"
        fill="none"
        stroke="var(--ui-color-game-pong-muted)"
        stroke-width="0.6"
        stroke-dasharray="2 2"
      />
      <circle
        cx="20"
        cy="20"
        r="5"
        fill="none"
        stroke="var(--ui-color-game-pong-muted)"
        stroke-width="0.6"
      />
      <g fill="var(--ui-color-game-pong-canvas)">
        <rect x="7" y="12" width="5" height="13" rx="2" />
        <rect x="29" y="19" width="5" height="13" rx="2" />
        <ellipse cx="25" cy="18" rx="4" ry="3" />
      </g>
      <rect
        x="6"
        y="10"
        width="5"
        height="13"
        rx="2"
        fill="var(--ui-color-player1)"
      />
      <rect
        x="28"
        y="17"
        width="5"
        height="13"
        rx="2"
        fill="var(--ui-color-player2)"
      />
      <rect
        x="6"
        y="10"
        width="5"
        height="13"
        rx="2"
        fill={`url(#${id}-shine)`}
      />
      <rect
        x="28"
        y="17"
        width="5"
        height="13"
        rx="2"
        fill={`url(#${id}-shine)`}
      />
      <circle cx="24" cy="16" r="3" fill="var(--ui-color-game-pong-ink)" />
      <circle cx="24" cy="16" r="3" fill={`url(#${id}-shine)`} />
      <path
        d="M7 2H32 Q38 2 38 9"
        fill="none"
        stroke="var(--ui-color-game-pong-ink)"
        stroke-opacity="0.4"
        stroke-width="0.5"
      />
    </>
  );
}

function CourtPaints(props: { readonly id: string }): JSX.Element {
  return (
    <defs>
      <linearGradient id={`${props.id}-shell`} x2="0.8" y2="1">
        <stop stop-color="var(--ui-color-game-pong-muted)" />
        <stop offset="0.18" stop-color="var(--ui-color-game-pong-surface)" />
        <stop offset="1" stop-color="var(--ui-color-game-pong-canvas)" />
      </linearGradient>
      <radialGradient id={`${props.id}-bed`} cx="0.2" cy="0.1" r="1">
        <stop stop-color="var(--ui-color-game-pong-surface)" />
        <stop offset="1" stop-color="var(--ui-color-game-pong-canvas)" />
      </radialGradient>
      <linearGradient id={`${props.id}-shine`} x2="1" y2="1">
        <stop stop-color="var(--ui-color-highlight)" stop-opacity="0.6" />
        <stop
          offset="0.48"
          stop-color="var(--ui-color-highlight)"
          stop-opacity="0"
        />
        <stop
          offset="1"
          stop-color="var(--ui-color-game-pong-canvas)"
          stop-opacity="0.65"
        />
      </linearGradient>
    </defs>
  );
}

function IconPaints(props: { id: string }): JSX.Element {
  return (
    <defs>
      <linearGradient id={`${props.id}-rack`} x2="0.75" y2="1">
        <stop stop-color="var(--ui-color-game-connect-four-muted)" />
        <stop
          offset="0.35"
          stop-color="var(--ui-color-game-connect-four-surface)"
        />
        <stop
          offset="1"
          stop-color="var(--ui-color-game-connect-four-canvas)"
        />
      </linearGradient>
      <radialGradient id={`${props.id}-hole`} cx="0.65" cy="0.85">
        <stop stop-color="var(--ui-color-game-connect-four-surface)" />
        <stop
          offset="1"
          stop-color="var(--ui-color-game-connect-four-canvas)"
        />
      </radialGradient>
      <linearGradient id={`${props.id}-gloss`} x2="0.7" y2="1">
        <stop
          stop-color="var(--ui-color-game-connect-four-ink)"
          stop-opacity="0.6"
        />
        <stop
          offset="0.45"
          stop-color="var(--ui-color-game-connect-four-ink)"
          stop-opacity="0"
        />
        <stop
          offset="1"
          stop-color="var(--ui-color-game-connect-four-canvas)"
          stop-opacity="0.5"
        />
      </linearGradient>
    </defs>
  );
}

function IconSocket(props: {
  row: number;
  column: number;
  paint: (name: string) => string;
}): JSX.Element {
  const filled = () =>
    props.row >= 2 || (props.row === 1 && props.column === 2);
  const red = () => props.row === 3 || props.column === 2;
  return (
    <g
      transform={`translate(${6.5 + props.column * 9} ${6.5 + props.row * 9})`}
    >
      <circle cy="0.5" r="3.7" fill={props.paint('hole')} />
      <Show when={filled()}>
        <circle
          r="3.25"
          fill={
            red()
              ? 'var(--ui-color-game-connect-four-one)'
              : 'var(--ui-color-game-connect-four-two)'
          }
        />
        <circle r="3.25" fill={props.paint('gloss')} />
        <circle
          r="2.3"
          fill="none"
          stroke="var(--ui-color-game-connect-four-canvas)"
          stroke-opacity="0.35"
          stroke-width="0.5"
        />
        <Show
          when={red()}
          fallback={
            <path
              d="M0-1.2 1.2 0 0 1.2-1.2 0Z"
              fill="var(--ui-color-game-connect-four-canvas)"
            />
          }
        >
          <circle r="0.8" fill="var(--ui-color-game-connect-four-ink)" />
        </Show>
      </Show>
      <path
        d="M-2.8 1.8a3.4 3.4 0 0 0 5.6 0"
        fill="none"
        stroke="var(--ui-color-game-connect-four-muted)"
        stroke-width="0.5"
      />
    </g>
  );
}

/** Cobalt molded rack and stamped counters, lit from the upper left. */
export function DiscsIcon(): JSX.Element {
  const id = createUniqueId();
  const paint = (name: string) => `url(#${id}-${name})`;
  return (
    <>
      <IconPaints id={id} />
      <rect width="40" height="40" rx="8" fill={paint('rack')} />
      <rect
        x="1"
        y="1"
        width="38"
        height="37"
        rx="7"
        fill="none"
        stroke="var(--ui-color-game-connect-four-muted)"
        stroke-width="0.6"
      />
      {[0, 1, 2, 3].flatMap((row) =>
        [0, 1, 2, 3].map((column) => (
          <IconSocket row={row} column={column} paint={paint} />
        ))
      )}
    </>
  );
}

/** Sand inlays, timber barriers and turned pawns share the playing board's finish. */
export function Walls(): JSX.Element {
  const id = createUniqueId();
  const paint = (name: string) => `url(#${id}-${name})`;
  return (
    <g class={tileStyles['walls-icon']}>
      <defs>
        <linearGradient id={`${id}-wood`} x2=".8" y2="1">
          <stop stop-color="var(--ui-color-game-quoridor-muted)" />
          <stop offset="1" stop-color="var(--ui-color-game-quoridor-ink)" />
        </linearGradient>
        <linearGradient id={`${id}-sand`} x2=".6" y2="1">
          <stop stop-color="var(--ui-color-game-quoridor-surface)" />
          <stop offset="1" stop-color="var(--ui-color-game-quoridor-canvas)" />
        </linearGradient>
        <radialGradient id={`${id}-light`} cx=".28" cy=".18" r=".8">
          <stop
            stop-color="var(--ui-color-game-quoridor-surface)"
            stop-opacity=".8"
          />
          <stop offset=".45" stop-color="currentColor" stop-opacity="0" />
          <stop
            offset="1"
            stop-color="var(--ui-color-game-quoridor-ink)"
            stop-opacity=".6"
          />
        </radialGradient>
      </defs>
      <rect width="40" height="40" rx="9" fill={paint('wood')} />
      <rect
        x="3"
        y="3"
        width="34"
        height="34"
        rx="6"
        class={tileStyles['walls-well']}
      />
      {[0, 1, 2].flatMap((row) =>
        [0, 1, 2].map((col) => (
          <rect
            x={4 + col * 11}
            y={4 + row * 11}
            width="10"
            height="10"
            rx="1.5"
            fill={paint('sand')}
            class={tileStyles['walls-inlay']}
          />
        ))
      )}
      <g fill={paint('wood')} class={tileStyles['walls-barriers']}>
        <rect x="3" y="13" width="22" height="3" rx="1" />
        <rect x="24" y="15" width="3" height="22" rx="1" />
      </g>
      <path d="M4 13.5h20M24.5 16v19" class={tileStyles['walls-edge']} />
      <g class={tileStyles['walls-red']} transform="translate(10 28)">
        <ellipse cy="5" rx="5.5" ry="2" class={tileStyles['walls-shadow']} />
        <path d="M-4 3q3-2 2-6h4Q1 1 4 3v2h-8z" />
        <circle cy="-4" r="3.5" />
        <path d="M-2-5q0-1 2-1M-2 3h3" class={tileStyles['walls-edge']} />
      </g>
      <g class={tileStyles['walls-gold']} transform="translate(30 8)">
        <ellipse cy="4" rx="4" ry="1.5" class={tileStyles['walls-shadow']} />
        <path d="m0-4 4 4-4 4-4-4z" />
        <path d="m-2 0 2-2" class={tileStyles['walls-edge']} />
      </g>
      <rect
        x=".5"
        y=".5"
        width="39"
        height="39"
        rx="8.5"
        fill={paint('light')}
        class={tileStyles['walls-rim']}
      />
    </g>
  );
}
