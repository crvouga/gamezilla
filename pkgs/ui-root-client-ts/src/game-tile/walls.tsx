import type { JSX } from '@solidjs/web';
import { createUniqueId } from 'solid-js';
import styles from './walls.module.css';

/** Sand inlays, timber barriers and turned pawns share the playing board's finish. */
export function Walls(): JSX.Element {
  const id = createUniqueId();
  const paint = (name: string) => `url(#${id}-${name})`;
  return (
    <g class={styles['icon']}>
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
      <rect x="3" y="3" width="34" height="34" rx="6" class={styles['well']} />
      {[0, 1, 2].flatMap((row) =>
        [0, 1, 2].map((col) => (
          <rect
            x={4 + col * 11}
            y={4 + row * 11}
            width="10"
            height="10"
            rx="1.5"
            fill={paint('sand')}
            class={styles['inlay']}
          />
        ))
      )}
      <g fill={paint('wood')} class={styles['barriers']}>
        <rect x="3" y="13" width="22" height="3" rx="1" />
        <rect x="24" y="15" width="3" height="22" rx="1" />
      </g>
      <path d="M4 13.5h20M24.5 16v19" class={styles['edge']} />
      <g class={styles['red']} transform="translate(10 28)">
        <ellipse cy="5" rx="5.5" ry="2" class={styles['shadow']} />
        <path d="M-4 3q3-2 2-6h4Q1 1 4 3v2h-8z" />
        <circle cy="-4" r="3.5" />
        <path d="M-2-5q0-1 2-1M-2 3h3" class={styles['edge']} />
      </g>
      <g class={styles['gold']} transform="translate(30 8)">
        <ellipse cy="4" rx="4" ry="1.5" class={styles['shadow']} />
        <path d="m0-4 4 4-4 4-4-4z" />
        <path d="m-2 0 2-2" class={styles['edge']} />
      </g>
      <rect
        x=".5"
        y=".5"
        width="39"
        height="39"
        rx="8.5"
        fill={paint('light')}
        class={styles['rim']}
      />
    </g>
  );
}
