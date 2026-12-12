import { Dock, Freight, Porter } from '@pkgs/game-ui-client-ts/warehouse-art';
import type { JSX } from '@solidjs/web';
import styles from './warehouse.module.css';

function symbol(draw: () => JSX.Element) {
  return function WarehouseSymbol(): JSX.Element {
    return (
      <svg class={styles['piece']} viewBox="0 0 40 40" aria-hidden="true">
        {draw()}
      </svg>
    );
  };
}

export const warehouseArt = {
  actor: symbol(Porter),
  object: symbol(() => <Freight />),
  settled: symbol(() => <Freight settled />),
  goal: symbol(Dock),
};
