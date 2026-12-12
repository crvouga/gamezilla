import { useTimers } from '@pkgs/clock-client-ts/solid';
import {
  CellGridBoard,
  type CellGridBoardProps,
} from '@pkgs/game-board-ui-client-ts/cell-grid-board';
import { dataAttrs } from '@pkgs/ui-root-shared-ts/component-id';
import { createEffect } from 'solid-js';
import { bindGrid } from './bind';
import type { ShipDrag } from './contact';
import styles from './surface.module.css';

type GridProps = CellGridBoardProps & {
  onHold?: ((cell: string) => boolean) | undefined;
  cancelAim?: (() => void) | undefined;
  pickup?: ((cell: string) => ShipDrag | undefined) | undefined;
};
/**
 * Displays a Battleship fleet or targeting grid as one keyboard and pointer
 * field. A ship can be dragged from any of its segments, and the browser's
 * own pinch zoom stays available.
 */
export function BattleshipNavigableGrid(props: GridProps) {
  let root: HTMLElement | undefined;
  const timers = useTimers();
  createEffect(
    () => Boolean(props.pickup ?? props.onActivate),
    (active) => {
      if (!active || !root) return;
      return bindGrid(root, {
        timers,
        hold: props.onHold,
        cancelAim: () => props.cancelAim?.(),
        pickup: (cell) => props.pickup?.(cell),
      });
    }
  );
  return (
    <div
      class={styles['shell']}
      data-fill={String(!!props.fill)}
      style={{ '--columns': props.columnLabels.length }}
      {...dataAttrs({ component: 'BattleshipNavigableGrid' })}
      data-placement={props.pickup ? 'true' : undefined}
      ref={(element) => {
        root = element;
      }}
    >
      <CellGridBoard {...props} />
    </div>
  );
}
