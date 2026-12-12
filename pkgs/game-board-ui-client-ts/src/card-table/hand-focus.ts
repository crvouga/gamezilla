import { moveFocus } from '@pkgs/ui-root-client-ts/move-focus';
import type { JSX } from '@solidjs/web';
import { createEffect, createSignal, untrack } from 'solid-js';

const MOVES: Readonly<Record<string, (at: number, last: number) => number>> = {
  ArrowRight: (at, last) => Math.min(last, at + 1),
  ArrowDown: (at, last) => Math.min(last, at + 1),
  ArrowLeft: (at) => Math.max(0, at - 1),
  ArrowUp: (at) => Math.max(0, at - 1),
  Home: () => 0,
  End: (_at, last) => last,
};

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

export const ONE_ROW_MAX = 7;
export const NARROW_ROW = 5;

export function handSplit(suits: readonly string[]): number {
  const count = suits.length;
  if (count <= ONE_ROW_MAX) return count;
  const middle = Math.ceil(count / 2);
  const fits = (top: number): boolean =>
    top <= ONE_ROW_MAX && count - top <= ONE_ROW_MAX;
  const boundaries = suits
    .map((_, at) => at)
    .filter((at) => at > 0 && suits[at] !== suits[at - 1] && fits(at))
    .sort((a, b) => Math.abs(a - middle) - Math.abs(b - middle) || b - a);
  return boundaries[0] ?? middle;
}

export function handPlace(
  index: number,
  suits: readonly string[]
): { readonly row: 0 | 1; readonly step: number } {
  const top = handSplit(suits);
  const bottom = suits.length - top;
  const wide = Math.max(top, bottom);
  if (index < top) return { row: 0, step: (wide - top) / 2 + index };
  const along = top === bottom ? 0.5 : (wide - bottom) / 2;
  return { row: 1, step: along + index - top };
}

export function handSpan(suits: readonly string[]): number {
  return Math.max(0, ...suits.map((_, at) => handPlace(at, suits).step));
}

export function handCardStyle(
  index: number,
  suits: readonly string[]
): JSX.CSSProperties {
  const place = handPlace(index, suits);
  return {
    '--fan-wide': String(Math.abs(index - (suits.length - 1) / 2)),
    '--hand-row': String(place.row),
    '--hand-step': String(place.step),
    '--hand-narrow-row': String(Math.floor(index / NARROW_ROW)),
    '--hand-narrow-step': String(index % NARROW_ROW),
  };
}
