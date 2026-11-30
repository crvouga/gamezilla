import type { JSX } from '@solidjs/web';
import { createUniqueId } from 'solid-js';
import { TrailMaterial } from '../trail-arena-parts/material';
import styles from './trails.module.css';

/** Two enamel cycles turning across a recessed arena, composed for an app icon. */
export function Trails(): JSX.Element {
  const id = `trail-icon-${createUniqueId()}`;
  return (
    <g class={styles['icon']}>
      <defs>
        <TrailMaterial id={id} />
        <pattern
          id={`${id}-grid`}
          width="4"
          height="4"
          patternUnits="userSpaceOnUse"
        >
          <path class={styles['grid']} d="M0 4V0H4" />
        </pattern>
        <pattern
          id={`${id}-stripe`}
          width="3"
          height="3"
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(45)"
        >
          <rect class={styles['ember']} width="3" height="3" />
          <path class={styles['stripe']} d="M0 0V3" />
        </pattern>
      </defs>
      <rect class={styles['base']} x="1" y="1" width="38" height="38" rx="9" />
      <rect
        x="1"
        y="1"
        width="38"
        height="36"
        rx="9"
        fill={`url(#${id}-rim)`}
      />
      <rect
        x="3"
        y="3"
        width="34"
        height="32"
        rx="7"
        fill={`url(#${id}-deck)`}
      />
      <rect class={styles['well']} x="5" y="5" width="30" height="28" rx="5" />
      <rect
        x="5"
        y="5"
        width="30"
        height="28"
        rx="5"
        fill={`url(#${id}-grid)`}
      />
      <g fill="none" stroke-linejoin="round" stroke-linecap="square">
        <path
          class={styles['contact']}
          d="M9 30V17H19V9M31 9V23H25V30"
          transform="translate(0 0.8)"
        />
        <path class={styles['cometTrail']} d="M9 30V17H19V9" />
        <path
          d="M31 9V23H25V30"
          stroke={`url(#${id}-stripe)`}
          stroke-width="3"
        />
        <path class={styles['shine']} d="M8 29V16H18V9M30 9V22H24V29" />
      </g>
      <g transform="translate(19 9)">
        <path class={styles['contactPiece']} d="M0 -4L2.5 -1V3H-2.5V-1Z" />
        <path class={styles['comet']} d="M0 -4L2.5 -1V2H-2.5V-1Z" />
        <path class={styles['visor']} d="M-1 -0.5L0 -1.5L1 -0.5" />
        <path d="M0 -4L2.5 -1V2H-2.5V-1Z" fill={`url(#${id}-bevel)`} />
      </g>
      <g transform="translate(25 30) rotate(180)">
        <path class={styles['contactPiece']} d="M0 -4L2.5 -1V3H-2.5V-1Z" />
        <path class={styles['ember']} d="M0 -4L2.5 -1V2H-2.5V-1Z" />
        <path class={styles['visor']} d="M-1 -0.5L0 -1.5L1 -0.5" />
      </g>
      <path class={styles['edge']} d="M3 12V10A7 7 0 0 1 10 3H28" />
    </g>
  );
}
