import type { Timers } from '@pkgs/clock-shared-ts/types';
import type { RoomError } from '@pkgs/room-root-shared-ts/types';
import type { WaitOptions } from './room-receipt';

export type RoomStatus = {
  readonly isConnected: boolean;
  readonly isSynced: boolean;
  readonly hasSyncedState: boolean;
  readonly hasRoster: boolean;
  readonly closed: boolean;
  readonly lastError: RoomError | Error | null;
};

export const OFFLINE_STATUS: RoomStatus = Object.freeze({
  isConnected: false,
  isSynced: false,
  hasSyncedState: false,
  hasRoster: false,
  closed: false,
  lastError: null,
});

type Stop = () => void;
type Options<T> = { immediate?: boolean; equal?: (a: T, b: T) => boolean };
export interface Readable<T> {
  read(): T;
  watch(listener: (value: T) => void, options?: Options<T>): Stop;
  watch<U>(
    select: (value: T) => U,
    listener: (value: U) => void,
    options?: Options<U>
  ): Stop;
}

// Subscribe lazily. In particular, never materialize a log just to detect changes.
export function readable<T>(
  read: () => T,
  subscribe: (listener: () => void) => Stop
): Readable<T> {
  function observe<U>(
    select: (value: T) => U,
    listener: (value: U) => void,
    options?: Options<U>
  ): Stop {
    let source = read();
    let previous = select(source);
    const equal = options?.equal ?? Object.is;
    const stop = subscribe(() => {
      const next = read();
      if (Object.is(next, source)) return;
      source = next;
      const value = select(next);
      if (equal(previous, value)) return;
      previous = value;
      listener(value);
    });
    if (options?.immediate) {
      try {
        listener(previous);
      } catch (error) {
        stop();
        throw error;
      }
    }
    return stop;
  }
  function watch(listener: (value: T) => void, options?: Options<T>): Stop;
  function watch<U>(
    select: (value: T) => U,
    listener: (value: U) => void,
    options?: Options<U>
  ): Stop;
  function watch<U>(
    first: (value: T) => U,
    second?: Options<T> | ((value: U) => void),
    options?: Options<U>
  ): Stop {
    return typeof second === 'function'
      ? observe(first, second, options)
      : observe((value) => value, first, second);
  }
  return { read, watch };
}

export function waitForReady(
  status: Readable<RoomStatus>,
  timers: Timers,
  { timeoutMs = 2000, signal }: WaitOptions = {}
): Promise<void> {
  if (status.read().closed) return Promise.reject(new Error('room closed'));
  if (status.read().isSynced) return Promise.resolve();
  return new Promise<void>((resolve, reject) => {
    const abort = () => finish(new Error('room wait aborted'));
    const stop = status.watch((status) => {
      if (status.closed) finish(new Error('room closed'));
      else if (status.isSynced) finish();
    });
    const timer = timers.setTimeout(
      () => finish(new Error('timeout waiting for welcome')),
      timeoutMs
    );
    const finish = (error?: Error) => {
      timers.clearTimeout(timer);
      stop();
      signal?.removeEventListener('abort', abort);
      if (error) reject(error);
      else resolve();
    };
    if (signal?.aborted) abort();
    else signal?.addEventListener('abort', abort);
  });
}
