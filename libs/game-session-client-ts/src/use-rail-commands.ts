import { observeElementResize } from '@pkgs/ui-root-client-ts/observe-element-resize';
import { useLayoutMode } from '@pkgs/ui-root-client-ts/use-layout-mode';
import { type Accessor, createEffect, createSignal } from 'solid-js';

export const RAIL_MIN_WIDTH = 880;

const PLAYED_COLUMN = '[data-game-column]:has(> [data-game-fixed])';

export type RailCommands = {
  readonly inline: Accessor<boolean>;
};

export function createRailCommands(): RailCommands {
  const mode = useLayoutMode();
  const [measured, setMeasured] = createSignal<boolean>();
  createEffect(
    () => undefined,
    () => {
      const column = document.querySelector(PLAYED_COLUMN);
      if (column === null) return undefined;
      const read = (): void => {
        const width = column.getBoundingClientRect().width;
        if (width > 0) setMeasured(width >= RAIL_MIN_WIDTH);
      };
      read();
      return observeElementResize(column, read);
    }
  );
  return { inline: () => measured() ?? mode() === 'wide' };
}
