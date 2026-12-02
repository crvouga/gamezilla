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
/** Hard cap on polls; the deadline normally ends the wait long before this. */
const MAX_POLLS = 10_000_000;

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

  for (let poll = 0; poll < MAX_POLLS && now() <= deadline; poll++) {
    try {
      const value = await fn();
      if (value) {
        return value;
      }
    } catch (error) {
      lastError = error;
    }
    await betweenPolls(pump, intervalMs, timers);
  }

  throw new TimeoutError(
    `Timed out after ${timeoutMs}ms waiting for ${description}`,
    timeoutMs,
    { cause: lastError }
  );
}

async function betweenPolls(
  pump: WaitPump | undefined,
  intervalMs: number,
  timers: Timers
): Promise<void> {
  if (pump !== undefined) {
    await pump();
    return;
  }
  await sleep(intervalMs, timers);
}

function sleep(ms: number, timers: Timers): Promise<void> {
  return new Promise((resolve) => {
    timers.setTimeout(resolve, ms);
  });
}
