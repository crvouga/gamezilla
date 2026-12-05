import type { Assert } from '@pkgs/assert-root-shared-ts/assert';
import { hotAssert } from '@pkgs/assert-root-shared-ts/hot-asserts';
import type { Timers } from '@pkgs/clock-shared-ts/types';
import {
  createContext,
  createMemo,
  createSignal,
  onCleanup,
  untrack,
} from 'solid-js';

export type ScreenQueryOpeningValue = Timers | (() => Timers | null) | null;

export const ScreenQueryOpening = createContext<ScreenQueryOpeningValue>(null);

export function resolveScreenQueryOpening(
  value: ScreenQueryOpeningValue
): Timers | null {
  return typeof value === 'function' ? untrack(value) : value;
}

export function observeQueryRead(
  subscribe: (notify: () => void) => () => void,
  answered: () => boolean,
  timers: Timers | null
) {
  const [changes, setChanges] = createSignal(0);
  let finish: (() => void) | undefined;
  // The initial snapshot is read after subscribe returns. Some observers
  // publish it synchronously while the enclosing query memo is being built.
  let subscribed = false;
  const unsubscribe = subscribe(() => {
    if (!subscribed) return;
    if (finish && answered()) finish();
    setChanges((count) => count + 1);
  });
  subscribed = true;
  onCleanup(unsubscribe);
  const opening = createMemo(() => {
    if (!timers || answered()) return true;
    return new Promise<boolean>((resolve) => {
      const timeout = timers.setTimeout(() => finish?.(), 400);
      finish = () => {
        timers.clearTimeout(timeout);
        finish = undefined;
        resolve(true);
      };
      onCleanup(finish);
    });
  });
  return () => {
    const result = opening();
    if (!timers) {
      const check: Assert = hotAssert();
      check.ok(
        result === true,
        'In-app query read must never suspend navigation when ScreenQueryOpening is inactive'
      );
    }
    return changes();
  };
}
