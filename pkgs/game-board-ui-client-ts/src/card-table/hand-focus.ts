import { moveFocus } from '@pkgs/ui-root-client-ts/move-focus';
import { createEffect, createSignal, untrack } from 'solid-js';

const MOVES: Readonly<Record<string, (at: number, last: number) => number>> = {
  ArrowRight: (at, last) => Math.min(last, at + 1),
  ArrowDown: (at, last) => Math.min(last, at + 1),
  ArrowLeft: (at) => Math.max(0, at - 1),
  ArrowUp: (at) => Math.max(0, at - 1),
  Home: () => 0,
  End: (_at, last) => last,
};

/** Roving focus over the hand: one card is the tab stop, arrow keys move between cards. */
export function createHandFocus(
  ids: () => readonly string[],
  row: () => HTMLDivElement | undefined
) {
  const [current, setCurrent] = createSignal(0);
  const buttons = () =>
    row()?.querySelectorAll<HTMLButtonElement>('button') ?? [];
  const focusAt = (at: number): void => {
    const next = Math.max(0, Math.min(at, ids().length - 1));
    setCurrent(next);
    buttons()[next]?.focus();
  };
  let played = false;
  createEffect(
    () => ({ last: ids().length - 1, was: untrack(current) }),
    ({ last, was }) => {
      const at = Math.min(was, Math.max(0, last));
      setCurrent(at);
      const active = row()?.ownerDocument.activeElement;
      const lost =
        active === null ||
        active === undefined ||
        active === row()?.ownerDocument.body;
      if (played && lost) moveFocus(buttons()[at]);
      played = false;
    },
    { defer: true }
  );
  const move = (event: KeyboardEvent, at: number): void => {
    const step = MOVES[event.key];
    if (step === undefined) return;
    event.preventDefault();
    focusAt(step(at, ids().length - 1));
  };
  return {
    current,
    setCurrent,
    move,
    markPlayed: () => {
      played = true;
    },
  };
}
