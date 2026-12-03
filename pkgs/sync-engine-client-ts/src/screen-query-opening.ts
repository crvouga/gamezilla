import type { Timers } from '@pkgs/clock-shared-ts/types';
import { createContext, createMemo, createSignal, onCleanup } from 'solid-js';

export const ScreenQueryOpening = createContext<Timers | null>(null);

export function observeQueryRead(
  subscribe: (notify: () => void) => () => void,
  answered: () => boolean,
  timers: Timers | null
) {
  const [changes, setChanges] = createSignal(0);
  let finish: (() => void) | undefined;
  onCleanup(
    subscribe(() => {
      if (finish && answered()) finish();
      setChanges((count) => count + 1);
    })
  );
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
    opening();
    return changes();
  };
}
