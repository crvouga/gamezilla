import type { JSX } from '@solidjs/web';
import { createUniqueId } from 'solid-js';
import styles from './letters.module.css';

/** A cream letter cross seated in the same garden-green tray as the board. */
export function Letters(): JSX.Element {
  const faceId = createUniqueId();
  const trayId = createUniqueId();
  return (
    <g>
      <defs>
        <linearGradient id={faceId} x1="0" y1="0" x2="1" y2="1">
          <stop class={styles['cream']} offset="0" />
          <stop class={styles['honey']} offset="1" />
        </linearGradient>
        <linearGradient id={trayId} x1="0" y1="0" x2="1" y2="1">
          <stop class={styles['sage']} offset="0" />
          <stop class={styles['green']} offset="1" />
        </linearGradient>
      </defs>
      <rect
        fill={`url(#${trayId})`}
        class={styles['rim']}
        x="1"
        y="1"
        width="38"
        height="38"
        rx="8"
      />
      <rect class={styles['well']} x="4" y="4" width="32" height="32" rx="5" />
      <path class={styles['grid']} d="M4 14h32M4 25h32M14 4v32M25 4v32" />
      <rect class={styles['coral']} x="5" y="5" width="8" height="8" rx="1" />
      <rect class={styles['blue']} x="27" y="27" width="8" height="8" rx="1" />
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
        class={styles['shadow']}
        x="0"
        y="2"
        width="17"
        height="19"
        rx="3"
      />
      <rect class={styles['edge']} width="17" height="19" rx="3" />
      <rect
        fill={`url(#${props.faceId})`}
        class={styles['face']}
        width="17"
        height="17"
        rx="3"
      />
      <path class={styles['light']} d="M3 1h11q2 0 2 2" />
      <text
        class={styles['glyph']}
        x="8"
        y="13"
        font-size="13"
        text-anchor="middle"
      >
        {props.letter}
      </text>
      <text class={styles['glyph']} x="12" y="15" font-size="4">
        {props.points}
      </text>
    </g>
  );
}
