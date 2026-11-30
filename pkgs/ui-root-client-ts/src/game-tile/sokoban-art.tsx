/** @jsxImportSource @solidjs/web */
import type { JSX } from '@solidjs/web';
import styles from './sokoban-art.module.css';

/** Amber cargo on a slate loading bay, with the board's raised masonry. */
export function Crates(): JSX.Element {
  return (
    <g class={styles['warehouse']}>
      <path class={styles['floor']} d="M0 0h40v40H0z" />
      <path class={styles['joints']} d="M0 13h40M0 26h40M13 0v40M26 0v40" />
      <g class={styles['masonry']}>
        <rect x="2" y="2" width="11" height="7" rx="1" />
        <rect x="15" y="2" width="11" height="7" rx="1" />
        <rect x="28" y="2" width="10" height="7" rx="1" />
        <rect x="2" y="11" width="7" height="11" rx="1" />
      </g>
      <path class={styles['crown']} d="M3 8V3h9m4 5V3h9m4 5V3h8M3 21v-9h5" />
      <rect
        class={styles['goal']}
        x="27"
        y="27"
        width="10"
        height="10"
        rx="2"
      />
      <circle class={styles['goalDot']} cx="32" cy="32" r="2" />
      <path class={styles['shadow']} d="m10 18 9-7 13 7v17H10z" />
      <path class={styles['top']} d="m10 18 7-7h14l-7 7z" />
      <path class={styles['side']} d="m24 18 7-7v17l-7 7z" />
      <rect
        class={styles['cargo']}
        x="10"
        y="18"
        width="14"
        height="17"
        rx="1"
      />
      <path class={styles['grain']} d="M12 24h10m-10 5h10m-3-16h9" />
      <path class={styles['brace']} d="m12 32 10-12" />
      <path class={styles['edge']} d="M11 34V19h12m-12-1 6-6h13" />
      <g class={styles['nails']}>
        <circle cx="13" cy="31" r=".8" />
        <circle cx="21" cy="22" r=".8" />
      </g>
    </g>
  );
}
