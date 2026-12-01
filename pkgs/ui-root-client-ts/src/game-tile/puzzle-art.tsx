import type { JSX } from '@solidjs/web';
import { createUniqueId } from 'solid-js';
import styles from './puzzle-art.module.css';

/** Sand inlays, timber barriers and turned pawns share the playing board's finish. */
export function Walls(): JSX.Element {
  const id = createUniqueId();
  const paint = (name: string) => `url(#${id}-${name})`;
  return (
    <g class={styles['walls-icon']}>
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
            stop-opacity=".22"
          />
          <stop offset=".45" stop-color="currentColor" stop-opacity="0" />
          <stop
            offset="1"
            stop-color="var(--ui-color-game-quoridor-ink)"
            stop-opacity=".35"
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
        class={styles['walls-well']}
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
            class={styles['walls-inlay']}
          />
        ))
      )}
      <g fill={paint('wood')} class={styles['walls-barriers']}>
        <rect x="3" y="13" width="22" height="3" rx="1" />
        <rect x="24" y="15" width="3" height="22" rx="1" />
      </g>
      <path d="M4 13.5h20M24.5 16v19" class={styles['walls-edge']} />
      <g class={styles['walls-red']} transform="translate(10 28)">
        <ellipse cy="5" rx="5.5" ry="2" class={styles['walls-shadow']} />
        <path d="M-4 3q3-2 2-6h4Q1 1 4 3v2h-8z" />
        <circle cy="-4" r="3.5" />
        <path d="M-2-5q0-1 2-1M-2 3h3" class={styles['walls-edge']} />
      </g>
      <g class={styles['walls-gold']} transform="translate(30 8)">
        <ellipse cy="4" rx="4" ry="1.5" class={styles['walls-shadow']} />
        <path d="m0-4 4 4-4 4-4-4z" />
        <path d="m-2 0 2-2" class={styles['walls-edge']} />
      </g>
      <rect
        x=".5"
        y=".5"
        width="39"
        height="39"
        rx="8.5"
        fill={paint('light')}
        class={styles['walls-rim']}
      />
    </g>
  );
}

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

/**
 * Orange and purple cables routed between their sockets across a recessed
 * slate grid, matching the Numberlink board's raised, patterned cables.
 */
export function Paths(): JSX.Element {
  const slateId = createUniqueId();
  return (
    <g class={styles['path-icon-icon']}>
      <defs>
        <linearGradient id={slateId} x1="0" y1="0" x2="1" y2="1">
          <stop class={styles['path-icon-lit-slate']} offset="0" />
          <stop class={styles['path-icon-dark-slate']} offset="1" />
        </linearGradient>
      </defs>
      <rect
        class={styles['path-icon-rim']}
        x="1"
        y="1"
        width="38"
        height="38"
        rx="9"
      />
      <rect
        fill={`url(#${slateId})`}
        class={styles['path-icon-slate']}
        x="3"
        y="3"
        width="34"
        height="33"
        rx="7"
      />
      <path
        class={styles['path-icon-grid']}
        d="M14 4v31M25 4v31M4 14h32M4 25h32"
      />
      <g class={styles['path-icon-orange']}>
        <path class={styles['path-icon-seat']} d="M9 9v22h11" />
        <path class={styles['path-icon-cable']} d="M9 9v22h11" />
        <path class={styles['path-icon-shine']} d="M8 9v21h12" />
        <circle class={styles['path-icon-socket']} cx="9" cy="9" r="4" />
        <circle class={styles['path-icon-socket']} cx="20" cy="31" r="4" />
        <circle class={styles['path-icon-pin']} cx="9" cy="9" r="2" />
        <circle class={styles['path-icon-pin']} cx="20" cy="31" r="2" />
      </g>
      <g class={styles['path-icon-purple']}>
        <path class={styles['path-icon-seat']} d="M31 9H20v11h11v11" />
        <path class={styles['path-icon-cable']} d="M31 9H20v11h11v11" />
        <path class={styles['path-icon-shine']} d="M31 8H19v11h11v12" />
        <circle class={styles['path-icon-socket']} cx="31" cy="9" r="4" />
        <circle class={styles['path-icon-socket']} cx="31" cy="31" r="4" />
        <circle class={styles['path-icon-pin']} cx="31" cy="9" r="2" />
        <circle class={styles['path-icon-pin']} cx="31" cy="31" r="2" />
      </g>
      <path class={styles['path-icon-edge']} d="M4 11a7 7 0 0 1 7-7h18" />
    </g>
  );
}

/** A cream letter cross seated in the same garden-green tray as the board. */
export function Letters(): JSX.Element {
  const faceId = createUniqueId();
  const trayId = createUniqueId();
  return (
    <g>
      <defs>
        <linearGradient id={faceId} x1="0" y1="0" x2="1" y2="1">
          <stop class={styles['letter-cream']} offset="0" />
          <stop class={styles['letter-honey']} offset="1" />
        </linearGradient>
        <linearGradient id={trayId} x1="0" y1="0" x2="1" y2="1">
          <stop class={styles['letter-sage']} offset="0" />
          <stop class={styles['letter-green']} offset="1" />
        </linearGradient>
      </defs>
      <rect
        fill={`url(#${trayId})`}
        class={styles['letter-rim']}
        x="1"
        y="1"
        width="38"
        height="38"
        rx="8"
      />
      <rect
        class={styles['letter-well']}
        x="4"
        y="4"
        width="32"
        height="32"
        rx="5"
      />
      <path
        class={styles['letter-grid']}
        d="M4 14h32M4 25h32M14 4v32M25 4v32"
      />
      <rect
        class={styles['letter-coral']}
        x="5"
        y="5"
        width="8"
        height="8"
        rx="1"
      />
      <rect
        class={styles['letter-blue']}
        x="27"
        y="27"
        width="8"
        height="8"
        rx="1"
      />
      <LetterPiece
        faceId={faceId}
        transform="translate(5 13) rotate(-9 9 11)"
        letter="A"
        points="1"
      />
      <LetterPiece
        faceId={faceId}
        transform="translate(18 5) rotate(8 9 10)"
        letter="Z"
        points="10"
      />
    </g>
  );
}

function LetterPiece(props: {
  faceId: string;
  transform: string;
  letter: string;
  points: string;
}): JSX.Element {
  return (
    <g transform={props.transform}>
      <rect
        class={styles['letter-shadow']}
        x="0"
        y="2"
        width="17"
        height="19"
        rx="3"
      />
      <rect class={styles['letter-edge']} width="17" height="19" rx="3" />
      <rect
        fill={`url(#${props.faceId})`}
        class={styles['letter-face']}
        width="17"
        height="17"
        rx="3"
      />
      <path class={styles['letter-light']} d="M3 1h11q2 0 2 2" />
      <text
        class={styles['letter-glyph']}
        x="8"
        y="13"
        font-size="13"
        text-anchor="middle"
      >
        {props.letter}
      </text>
      <text class={styles['letter-glyph']} x="12" y="15" font-size="4">
        {props.points}
      </text>
    </g>
  );
}

/**
 * A recessed violet court with its dashed markings and centre circle, the
 * same tabletop finish as the Pong board, at app-icon size.
 */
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
        <stop stop-color="var(--ui-color-highlight)" stop-opacity="0.16" />
        <stop
          offset="0.48"
          stop-color="var(--ui-color-highlight)"
          stop-opacity="0"
        />
        <stop
          offset="1"
          stop-color="var(--ui-color-game-pong-canvas)"
          stop-opacity="0.4"
        />
      </linearGradient>
    </defs>
  );
}
