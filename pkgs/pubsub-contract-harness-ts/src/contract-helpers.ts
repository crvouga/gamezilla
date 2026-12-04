import { expect } from 'bun:test';
import type { Clock, Timers } from '@pkgs/clock-shared-ts/types';

import type { PubSub } from '@pkgs/pubsub-root-shared-ts/interface';

export type ContractIo = {
  readonly clock: Clock;
  readonly timers: Timers;
};

export type ContractIoSource = () => ContractIo;

export function waitMs(io: ContractIoSource, ms: number): Promise<void> {
  const { timers } = io();
  return new Promise((resolve) => {
    timers.setTimeout(resolve, ms);
  });
}

function waitAttemptBound(timeoutMs: number, intervalMs: number): number {
  if (!(Number.isFinite(timeoutMs) && intervalMs > 0)) {
    throw new Error('waitUntil needs a finite timeout and a positive interval');
  }
  return Math.ceil(timeoutMs / intervalMs) + 1;
}

export async function waitUntil(
  io: ContractIoSource,
  predicate: () => boolean,
  timeoutMs = 2000,
  intervalMs = 20
): Promise<void> {
  const { clock } = io();
  const deadline = clock.now() + timeoutMs;
  const attempts = waitAttemptBound(timeoutMs, intervalMs);
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    if (clock.now() >= deadline) break;
    if (predicate()) return;
    await waitMs(io, intervalMs);
  }
  throw new Error('waitUntil timed out');
}

export function collect(
  ps: PubSub,
  topic: string
): {
  items: unknown[];
  unsub: () => void;
} {
  const items: unknown[] = [];
  const unsub = ps.subscribe(topic, (data) => {
    items.push(data);
  });
  return { items, unsub };
}

export async function awaitSubscriptionLive(
  io: ContractIoSource,
  ps: PubSub,
  topic: string,
  items: unknown[]
): Promise<void> {
  const probe = { probe: topic };
  await ps.publish(topic, probe);
  const seen = (): boolean =>
    items.some((item) => JSON.stringify(item) === JSON.stringify(probe));
  await waitUntil(io, seen, 5000);
  items.length = 0;
}

export async function expectRejects(
  fn: () => unknown | Promise<unknown>
): Promise<unknown> {
  try {
    await fn();
  } catch (err) {
    return err;
  }
  expect('expected throw').toBe('did not throw');
  return undefined;
}
