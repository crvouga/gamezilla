/** @jsxImportSource @solidjs/web */
import type { JSX } from '@solidjs/web';
import styles from './game-tile.module.css';

/** A heart-led paper fan seated in the same padded green felt as the table. */
export function Cards(): JSX.Element {
  return (
    <>
      <rect
        class={styles['cardsRail']}
        x="1"
        y="1"
        width="38"
        height="38"
        rx="9"
      />
      <rect
        class={styles['cardsFelt']}
        x="4"
        y="4"
        width="32"
        height="32"
        rx="7"
      />
      <g transform="rotate(-20 20 23)">
        <rect
          class={styles['cardsPaper']}
          x="7"
          y="8"
          width="18"
          height="25"
          rx="2"
        />
        <path
          class={styles['cardsBlack']}
          d="m12 11 2 3-2 3-2-3zm6 7c-5 4-5 7-2 7l-1 2h5l-1-2c3 0 3-3-1-7z"
        />
      </g>
      <g transform="rotate(12 24 22)">
        <rect
          class={styles['cardsPaper']}
          x="16"
          y="8"
          width="18"
          height="25"
          rx="2"
        />
        <path
          class={styles['c1']}
          d="M25 26c-7-5-8-8-5-10 2-1 4 0 5 2 1-2 3-3 5-2 3 2 2 5-5 10zM20 14c-3-2-3-3-2-4 1 0 2 0 2 1 1-1 2-1 3-1 1 1 0 2-3 4z"
        />
        <path class={styles['cardsEdge']} d="M18 30h14M18 10v18" />
      </g>
    </>
  );
}
