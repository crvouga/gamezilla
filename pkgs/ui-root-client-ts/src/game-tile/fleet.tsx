import type { JSX } from '@solidjs/web';
import { createUniqueId } from 'solid-js';
import styles from './game-tile.module.css';

/** A steel fleet and glossy pegs set into the same navy chart as the board. */
export function Fleet(): JSX.Element {
  const metal = createUniqueId();
  const water = createUniqueId();
  const peg = createUniqueId();
  return (
    <>
      <defs>
        <linearGradient id={metal} x1="0" y1="0" x2="1" y2="1">
          <stop class={styles['fleetMetalLight']} />
          <stop offset="0.55" class={styles['fleetMetalMid']} />
          <stop offset="1" class={styles['fleetMetalDark']} />
        </linearGradient>
        <linearGradient id={water} x1="0" y1="0" x2="1" y2="1">
          <stop class={styles['fleetWaterLight']} />
          <stop offset="1" class={styles['fleetWaterDark']} />
        </linearGradient>
        <radialGradient id={peg} cx="0.3" cy="0.2" r="0.8">
          <stop class={styles['fleetPegLight']} />
          <stop offset="0.5" class={styles['fleetPegMid']} />
          <stop offset="1" class={styles['fleetPegDark']} />
        </radialGradient>
      </defs>
      <rect
        class={styles['fleetRim']}
        x="1"
        y="1"
        width="38"
        height="38"
        rx="8"
      />
      <rect fill={`url(#${water})`} x="3" y="3" width="34" height="34" rx="6" />
      <path
        class={styles['fleetGrid']}
        d="M4 12h32M4 20h32M4 28h32M12 4v32M20 4v32M28 4v32"
      />
      <g transform="rotate(-35 20 22)">
        <path class={styles['fleetShadow']} d="M6 20h23l7 5-7 5H6z" />
        <path fill={`url(#${metal})`} d="M5 17h23l7 5-7 5H5z" />
        <path class={styles['fleetDeck']} d="M7 19h20l5 3-5 3H7z" />
        <rect
          fill={`url(#${metal})`}
          x="13"
          y="18"
          width="10"
          height="7"
          rx="2"
        />
        <path class={styles['fleetHighlight']} d="M7 18h20l5 3M14 19h8" />
        <path class={styles['fleetGrid']} d="M10 20v4m16-4v4" />
      </g>
      <circle class={styles['fleetShadow']} cx="10" cy="10" r="4" />
      <circle fill={`url(#${peg})`} cx="9" cy="8" r="3.5" />
      <path class={styles['fleetHighlight']} d="M7 8a2 2 0 0 1 2-2" />
      <circle class={styles['fleetShadow']} cx="31" cy="32" r="3.5" />
      <circle fill={`url(#${metal})`} cx="30" cy="30" r="3" />
      <path
        class={styles['fleetHighlight']}
        d="M28.5 30a1.5 1.5 0 0 1 1.5-1.5"
      />
    </>
  );
}
