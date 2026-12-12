import {
  Dock,
  Freight,
  Porter,
} from '@pkgs/game-ui-client-ts/game-tile/puzzle-art';
import type { JSX } from '@solidjs/web';
import styles from './warehouse.module.css';

export function symbol(draw: () => JSX.Element) {
  return function WarehouseSymbol(): JSX.Element {
    return (
      <svg class={styles['piece']} viewBox="0 0 40 40" aria-hidden="true">
        {draw()}
      </svg>
    );
  };
}

const cargo = symbol(Freight);

export const warehouseArt = {
  actor: symbol(Porter),
  object: cargo,
  settled: cargo,
  goal: symbol(Dock),
};
