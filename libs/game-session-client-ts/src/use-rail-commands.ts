import { useSpaceSessionStatus } from '@pkgs/space-ui-client-ts/space-shell';
import { observeElementResize } from '@pkgs/ui-root-client-ts/observe-element-resize';
import { useLayoutMode } from '@pkgs/ui-root-client-ts/use-layout-mode';
import { type Accessor, createEffect, createSignal } from 'solid-js';

export const RAIL_MIN_WIDTH = 880;

const PLAYED_COLUMN = '[data-game-column]:has(> [data-game-fixed])';

export type RailCommands = {
  readonly inline: Accessor<boolean>;
  readonly slots: Accessor<number>;
};

export function actionSlots(width: number): number {
  return Math.max(0, Math.floor((width - 12) / 72));
}

export function createRailCommands(): RailCommands {
  const session = useSpaceSessionStatus();
  const mode = useLayoutMode();
  const [measured, setMeasured] = createSignal(0);
  createEffect(
    () => undefined,
    () => {
      const column = document.querySelector(PLAYED_COLUMN);
      if (column === null) return undefined;
      const read = (): void => {
        const width = column.getBoundingClientRect().width;
        if (width > 0) setMeasured(width);
      };
      read();
      return observeElementResize(column, read);
    }
  );
  return {
    inline: () =>
      !session &&
      (measured() ? measured() >= RAIL_MIN_WIDTH : mode() === 'wide'),
    slots: () => actionSlots(measured()),
  };
}
