import type { Timers } from '@pkgs/clock-shared-ts/types';

import { TimeoutError } from './timeout-error';

export type WaitPump = () => void | Promise<void>;

export type WaitUntilOptions = {
  timeoutMs?: number;
  intervalMs?: number;
  description?: string;
  pump?: WaitPump;
  now: () => number;
  timers: Timers;
};

const DEFAULT_TIMEOUT_MS = 5_000;
const DEFAULT_INTERVAL_MS = 50;

export async function waitUntil<T>(
  fn: () => T | Promise<T>,
  options: WaitUntilOptions
): Promise<NonNullable<T>> {
  const now = options.now;
  const timers = options.timers;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const intervalMs = options.intervalMs ?? DEFAULT_INTERVAL_MS;
  const description = options.description ?? 'condition';
  const pump = options.pump;
  const deadline = now() + timeoutMs;
  let lastError: unknown;

  while (now() <= deadline) {
    try {
      const value = await fn();
      if (value) {
        return value as NonNullable<T>;
      }
    } catch (error) {
      lastError = error;
    }
    if (pump !== undefined) {
      await pump();
    } else {
      await sleep(intervalMs, timers);
    }
  }

  throw new TimeoutError(
    `Timed out after ${timeoutMs}ms waiting for ${description}`,
    timeoutMs,
    { cause: lastError }
  );
}

function sleep(ms: number, timers: Timers): Promise<void> {
  return new Promise((resolve) => {
    timers.setTimeout(resolve, ms);
  });
}
