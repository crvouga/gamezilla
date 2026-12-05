import { observeElementResize } from '@pkgs/ui-root-client-ts/observe-element-resize';
import { type Accessor, createSignal, onSettled } from 'solid-js';
import {
  NARROW_WINDOW_WIDTH,
  TINY_WINDOW_WIDTH,
  type WindowControlRoom,
} from './window-manager-types';

function roomFor(width: number): WindowControlRoom {
  if (width <= 0) return 'full';
  if (width < TINY_WINDOW_WIDTH) return 'none';
  return width < NARROW_WINDOW_WIDTH ? 'menu' : 'full';
}

export function createWindowControlRoom(
  element: Accessor<HTMLElement | undefined>
): Accessor<WindowControlRoom> {
  const [room, setRoom] = createSignal<WindowControlRoom>('full');
  onSettled(() => {
    const window = element();
    if (window === undefined) return undefined;
    const read = (): void => {
      setRoom(roomFor(window.getBoundingClientRect().width));
    };
    read();
    return observeElementResize(window, read);
  });
  return room;
}
