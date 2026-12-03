import { untrack } from 'solid-js';

export function moveFocus(
  element: HTMLElement | null | undefined,
  options?: FocusOptions
): void {
  if (element === null || element === undefined) return;
  untrack(() => element.focus(options));
}

export function dropFocus(element: HTMLElement | null | undefined): void {
  if (element === null || element === undefined) return;
  untrack(() => element.blur());
}
