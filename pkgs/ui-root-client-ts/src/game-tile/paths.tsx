import type { JSX } from '@solidjs/web';
import { createUniqueId } from 'solid-js';
import styles from './paths.module.css';

export function Paths(): JSX.Element {
  const slateId = createUniqueId();
  return (
    <g class={styles['icon']}>
      <defs>
        <linearGradient id={slateId} x1="0" y1="0" x2="1" y2="1">
          <stop class={styles['lit-slate']} offset="0" />
          <stop class={styles['dark-slate']} offset="1" />
        </linearGradient>
      </defs>
      <rect class={styles['rim']} x="1" y="1" width="38" height="38" rx="9" />
      <rect
        fill={`url(#${slateId})`}
        class={styles['slate']}
        x="3"
        y="3"
        width="34"
        height="33"
        rx="7"
      />
      <path class={styles['grid']} d="M14 4v31M25 4v31M4 14h32M4 25h32" />
      <g class={styles['orange']}>
        <path class={styles['seat']} d="M9 9v22h11" />
        <path class={styles['cable']} d="M9 9v22h11" />
        <path class={styles['shine']} d="M8 9v21h12" />
        <circle class={styles['socket']} cx="9" cy="9" r="4" />
        <circle class={styles['socket']} cx="20" cy="31" r="4" />
        <circle class={styles['pin']} cx="9" cy="9" r="2" />
        <circle class={styles['pin']} cx="20" cy="31" r="2" />
      </g>
      <g class={styles['purple']}>
        <path class={styles['seat']} d="M31 9H20v11h11v11" />
        <path class={styles['cable']} d="M31 9H20v11h11v11" />
        <path class={styles['shine']} d="M31 8H19v11h11v12" />
        <circle class={styles['socket']} cx="31" cy="9" r="4" />
        <circle class={styles['socket']} cx="31" cy="31" r="4" />
        <circle class={styles['pin']} cx="31" cy="9" r="2" />
        <circle class={styles['pin']} cx="31" cy="31" r="2" />
      </g>
      <path class={styles['edge']} d="M4 11a7 7 0 0 1 7-7h18" />
    </g>
  );
}
