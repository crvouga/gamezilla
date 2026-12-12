import { useTimers } from '@pkgs/clock-client-ts/solid';
import {
  CellGridBoard,
  type CellGridBoardProps,
} from '@pkgs/game-board-ui-client-ts/cell-grid-board';
import { dataAttrs } from '@pkgs/ui-root-shared-ts/component-id';
import { createMemo, createSignal, onSettled, Show } from 'solid-js';
import { bindGrid } from './bind';
import { FIT } from './camera';
import type { ShipDrag } from './contact';
import styles from './surface.module.css';

type GridProps = CellGridBoardProps & {
  fitLabel: string;
  onHold?: ((cell: string) => boolean) | undefined;
  cancelAim?: (() => void) | undefined;
  passive?: boolean;
  pickup?: ((cell: string) => ShipDrag | undefined) | undefined;
};
/**
 * Displays a Battleship fleet or targeting grid. At fit, a ship can be dragged
 * from any segment. Pinching zooms around the contact midpoint and dragging
 * pans the magnified grid. The passive overview stays at fit.
 */
export function BattleshipNavigableGrid(props: GridProps) {
  return (
    <Show when={!props.passive} fallback={<CellGridBoard {...props} />}>
      <InteractiveGrid {...props} />
    </Show>
  );
}
function InteractiveGrid(props: GridProps) {
  let root: HTMLElement | undefined;
  const timers = useTimers();
  const [view, setView] = createSignal(FIT);
  const preview = createMemo(() =>
    view().scale === 1 ? props.onPreview : undefined
  );
  onSettled(
    () =>
      root &&
      bindGrid(root, {
        view,
        timers,
        hold: (cell) => props.onHold?.(cell) ?? false,
        cancelAim: () => props.cancelAim?.(),
        setView: (next) => {
          if (view().scale === 1 && next.scale > 1) props.onPreview?.(null);
          setView(next);
        },
        pickup: (cell) => props.pickup?.(cell),
      })
  );
  return (
    <div
      class={styles['shell']}
      data-fill={String(!!props.fill)}
      style={{ '--columns': props.columnLabels.length }}
      {...dataAttrs({ component: 'BattleshipNavigableGrid' })}
    >
      <div
        class={styles['viewport']}
        data-battle-viewport=""
        data-scale={view().scale}
        ref={(element) => {
          root = element;
        }}
      >
        <div
          class={styles['plane']}
          style={{
            transform:
              view().scale === 1
                ? 'none'
                : `translate(${view().x}px,${view().y}px) scale(${view().scale})`,
          }}
        >
          <CellGridBoard {...props} onPreview={preview()} />
        </div>
      </div>
    </div>
  );
}
