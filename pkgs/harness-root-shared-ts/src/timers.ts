import type { Timers } from '@pkgs/clock-shared-ts/types';
import type { Scheduler } from './scheduler';

type Handle = { readonly id: number; cancelled: boolean };

function isHandle(value: unknown): value is Handle {
  return (
    (typeof value === 'object' || typeof value === 'function') &&
    value !== null &&
    'id' in value &&
    typeof value.id === 'number'
  );
}

function cancelHandle(live: Map<number, Handle>, handle: unknown): void {
  if (!isHandle(handle)) return;
  handle.cancelled = true;
  live.delete(handle.id);
}

const intervalSteps = {
  arm(scheduler: Scheduler, handle: Handle, fn: () => void, ms: number): void {
    scheduler.scheduleAfter(ms, () => {
      intervalSteps.fire(scheduler, handle, fn, ms);
    });
  },
  fire(scheduler: Scheduler, handle: Handle, fn: () => void, ms: number): void {
    if (handle.cancelled) return;
    fn();
    if (handle.cancelled) return;
    intervalSteps.arm(scheduler, handle, fn, ms);
  },
};

export function createTimers(scheduler: Scheduler): Timers {
  let nextId = 1;
  const live = new Map<number, Handle>();

  return {
    setTimeout: (fn: () => void, ms: number): unknown => {
      const handle: Handle = { id: nextId++, cancelled: false };
      live.set(handle.id, handle);
      scheduler.scheduleAfter(ms, () => {
        if (handle.cancelled) return;
        live.delete(handle.id);
        fn();
      });
      return handle;
    },
    clearTimeout: (handle: unknown): void => {
      cancelHandle(live, handle);
    },
    setInterval: (fn: () => void, ms: number): unknown => {
      const handle: Handle = { id: nextId++, cancelled: false };
      live.set(handle.id, handle);
      intervalSteps.arm(scheduler, handle, fn, ms);
      return handle;
    },
    clearInterval: (handle: unknown): void => {
      cancelHandle(live, handle);
    },
  };
}
