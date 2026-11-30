import { createEffect } from 'solid-js';
import type { PathGridBoardProps } from '../path-grid-pointer';

/** Keys that mean "play on the board" when nothing else has claimed them. */
const BOARD_KEYS = new Set([
  'ArrowLeft',
  'ArrowRight',
  'ArrowUp',
  'ArrowDown',
  'Enter',
  ' ',
]);

/** Focus that owns these keys itself: fields, menus, dialogs, other widgets. */
const OWNS_KEYS =
  'input, textarea, select, button, a[href], [contenteditable=""], [contenteditable="true"], [role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"], [role="toolbar"], [role="tablist"], [role="radiogroup"], [role="slider"], [role="grid"], [tabindex]:not([tabindex="-1"])';

/** The key landed on the page itself, not on anything that answers it. */
function unclaimed(event: KeyboardEvent): boolean {
  if (event.defaultPrevented || event.altKey) return false;
  if (!BOARD_KEYS.has(event.key)) return false;
  const target = event.target;
  if (!(target instanceof Element)) return true;
  const root = target.ownerDocument;
  if (target === root.body || target === root.documentElement) return true;
  return target.closest(OWNS_KEYS) === null;
}

/**
 * A playable board answers the keyboard from the moment its screen opens:
 * an arrow or Enter pressed while focus rests on the page (its heading, the
 * body) moves focus onto the board's current cell instead of being lost,
 * so a person never has to click the board before the keys work.
 */
export function createBoardKeyEntry(
  board: Pick<PathGridBoardProps, 'disabled' | 'onActivate' | 'onTraceStart'>,
  host: () => HTMLElement | undefined,
  enter: () => void
): void {
  const playable = (): boolean =>
    board.disabled !== true &&
    (board.onActivate !== undefined || board.onTraceStart !== undefined);
  createEffect(playable, (enabled) => {
    const document = host()?.ownerDocument;
    if (!enabled || document === undefined) return undefined;
    const listener = (event: KeyboardEvent): void => {
      if (!unclaimed(event)) return;
      if (host()?.contains(event.target as Node) === true) return;
      event.preventDefault();
      enter();
    };
    document.addEventListener('keydown', listener);
    return () => document.removeEventListener('keydown', listener);
  });
}
