import { observeElementResize } from '@pkgs/ui-root-client-ts/observe-element-resize';
import { type Accessor, createSignal, onSettled } from 'solid-js';
import { NARROW_WINDOW_WIDTH } from './window-manager-types';

export function createNarrowWindow(
  element: Accessor<HTMLElement | undefined>
): Accessor<boolean> {
  const [narrow, setNarrow] = createSignal(false);
  onSettled(() => {
    const window = element();
    if (window === undefined) return undefined;
    const read = (): void => {
      const { width } = window.getBoundingClientRect();
      setNarrow(width > 0 && width < NARROW_WINDOW_WIDTH);
    };
    read();
    return observeElementResize(window, read);
  });
  return narrow;
}
