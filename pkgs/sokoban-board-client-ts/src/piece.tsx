import type { JSX } from '@solidjs/web';
import styles from './warehouse.module.css';

type Piece = 'actor' | 'object' | 'settled';

function Worker(): JSX.Element {
  return (
    <>
      <path class={styles['uniform']} d="M5 40v-2q0-10 15-10t15 10v2z" />
      <circle class={styles['face']} cx="20" cy="21" r="10" />
      <path
        class={styles['helmet']}
        d="M9 18v-2a11 11 0 0 1 22 0v2h1.5a1.5 1.5 0 0 1 0 3h-25a1.5 1.5 0 0 1 0-3z"
      />
      <g class={styles['ink']}>
        <circle cx="16" cy="24.5" r="1.5" />
        <circle cx="24" cy="24.5" r="1.5" />
      </g>
    </>
  );
}

function Cargo(): JSX.Element {
  return (
    <>
      <path class={styles['timber']} d="M4 4h32v32H4z" />
      <path class={styles['timber']} d="M5 35 35 5" />
      <path
        class={`${styles['check']} ${styles['delivered']}`}
        d="m11 21 6.5 6.5L30 13"
      />
    </>
  );
}

/** The hard-hat worker the player moves, as the Sokoban board draws it. */
export function WarehouseWorker(): JSX.Element {
  return (
    <svg class={styles['piece']} viewBox="0 0 40 40" aria-hidden="true">
      <Worker />
    </svg>
  );
}

/** The planked crate, as the Sokoban board draws it. */
export function WarehouseCargo(): JSX.Element {
  return (
    <svg class={styles['piece']} viewBox="0 0 40 40" aria-hidden="true">
      <Cargo />
    </svg>
  );
}

export const warehouseArt = {
  actor: WarehouseWorker,
  object: WarehouseCargo,
  settled: WarehouseCargo,
} satisfies Record<Piece, () => JSX.Element>;
