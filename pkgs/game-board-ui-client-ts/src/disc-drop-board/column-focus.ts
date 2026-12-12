import { createSignal } from 'solid-js';
export function nextColumn(
  key: string,
  column: number,
  count: number
): number | null {
  if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(key)) return null;
  return key === 'Home'
    ? 0
    : key === 'End'
      ? count - 1
      : (column + (key === 'ArrowRight' ? 1 : count - 1)) % count;
}

export function focusVisible(element: Element): boolean {
  try {
    return element.matches(':focus-visible');
  } catch {
    return false;
  }
}

export function createColumnFocus(clearPreview: () => void) {
  const [focused, setFocused] = createSignal<number | null>(null);
  const [tabStop, setTabStop] = createSignal(0);
  const [keyboard, setKeyboard] = createSignal(false);
  const focus = (column: number | null, fromKeyboard = false): void => {
    setFocused(column);
    setKeyboard(column !== null && fromKeyboard);
    if (column !== null) {
      clearPreview();
      setTabStop(column);
    }
  };
  return { focused, focus, tabStop, keyboard };
}
