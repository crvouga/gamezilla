import { type Accessor, createMemo, createSignal, onCleanup } from 'solid-js';

export type LiveSource<T> = {
  readonly read: () => T;
  readonly subscribe: (listener: () => void) => () => void;
};

export function createLiveReading<T>(
  source: Accessor<LiveSource<T>>
): Accessor<T> {
  const reading = createMemo<Accessor<T>>(() => {
    const current = source();
    const [changes, setChanges] = createSignal(0);
    onCleanup(current.subscribe(() => setChanges((count) => count + 1)));
    return () => {
      changes();
      return current.read();
    };
  });
  return createMemo(() => reading()());
}

export function subscribeWithPolling(
  subscribe: (listener: () => void) => () => void,
  timers: {
    readonly setInterval: (fn: () => void, ms: number) => unknown;
    readonly clearInterval: (handle: unknown) => void;
  },
  everyMs: number
): (listener: () => void) => () => void {
  return (listener) => {
    const unsubscribe = subscribe(listener);
    const handle = timers.setInterval(listener, everyMs);
    return () => {
      unsubscribe();
      timers.clearInterval(handle);
    };
  };
}
