import { expect, test } from 'bun:test';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { createExternalReads } from '@pkgs/sync-engine-server-ts/external-reads';
import { RetryableQueryError } from '@pkgs/sync-engine-shared-ts/define-query';
import { z } from 'zod';

function open(
  options: {
    readonly maxConcurrent?: number;
    readonly failureBackoffMs?: number;
  } = {}
) {
  const time = createHarnessClock({ startMs: 1_000_000 });
  const reads = createExternalReads({
    now: time.clock.now,
    timers: time.timers,
    ...options,
  });
  return { time, reads };
}

const FRESH = {
  result: z.unknown(),
  maxAgeMs: 10_000,
  maxStaleMs: 60_000,
  timeoutMs: 1_000,
};

test('concurrent readers share one provider call and one cached value', async () => {
  const { reads } = open();
  let calls = 0;
  const load = async () => {
    calls += 1;
    return 'value';
  };
  const [a, b] = await Promise.all([
    reads.read({ key: 'k', ...FRESH }, load),
    reads.read({ key: 'k', ...FRESH }, load),
  ]);
  expect(a.value).toBe('value');
  expect(b.value).toBe('value');
  expect(calls).toBe(1);
  const again = await reads.read({ key: 'k', ...FRESH }, load);
  expect(again.origin).toBe('cache');
  expect(calls).toBe(1);
});

test('the as-of time is when the provider answered, not when the cache was read', async () => {
  const { reads, time } = open();
  const first = await reads.read({ key: 'k', ...FRESH }, async () => 1);
  time.clock.advance(5_000);
  const cached = await reads.read({ key: 'k', ...FRESH }, async () => 2);
  expect(cached.value).toBe(1);
  expect(cached.asOfMs).toBe(first.asOfMs);
});

test('a provider failure serves the stale value with its true age', async () => {
  const { reads, time } = open();
  const first = await reads.read({ key: 'k', ...FRESH }, async () => 'old');
  time.clock.advance(20_000);
  const stale = await reads.read(
    { key: 'k', ...FRESH },
    async (): Promise<string> => {
      throw new Error('down');
    }
  );
  expect(stale).toEqual({
    value: 'old',
    asOfMs: first.asOfMs,
    origin: 'stale',
  });
});

test('a failure without a usable stale value becomes a retryable refusal and backs off', async () => {
  const { reads, time } = open({ failureBackoffMs: 5_000 });
  let calls = 0;
  const failing = async (): Promise<string> => {
    calls += 1;
    throw new Error('down');
  };
  const first = reads.read({ key: 'k', ...FRESH }, failing);
  await expect(first).rejects.toBeInstanceOf(RetryableQueryError);
  await expect(
    reads.read({ key: 'k', ...FRESH }, failing)
  ).rejects.toMatchObject({
    code: 'source_unavailable',
  });
  expect(calls).toBe(1);
  time.clock.advance(5_000);
  await expect(
    reads.read({ key: 'k', ...FRESH }, failing)
  ).rejects.toBeInstanceOf(RetryableQueryError);
  expect(calls).toBe(2);
});

test('a provider retry-after hint sets the backoff', async () => {
  const { reads, time } = open({ failureBackoffMs: 100 });
  let calls = 0;
  const limited = async (): Promise<string> => {
    calls += 1;
    throw Object.assign(new Error('429'), { retryAfterMs: 30_000 });
  };
  await expect(
    reads.read({ key: 'k', ...FRESH }, limited)
  ).rejects.toMatchObject({
    retryAfterMs: 30_000,
  });
  time.clock.advance(10_000);
  await expect(
    reads.read({ key: 'k', ...FRESH }, limited)
  ).rejects.toBeDefined();
  expect(calls).toBe(1);
});

test('a slow provider is cut off at the deadline while the load keeps warming the cache', async () => {
  const { reads, time } = open();
  const slow = Promise.withResolvers<string>();
  const pending = reads.read({ key: 'k', ...FRESH }, () => slow.promise);
  time.clock.advance(1_000);
  await expect(pending).rejects.toMatchObject({ code: 'source_slow' });
  slow.resolve('late');
  await Promise.resolve();
  await Promise.resolve();
  const warmed = await reads.read({ key: 'k', ...FRESH }, async () => 'unused');
  expect(warmed).toMatchObject({ value: 'late', origin: 'cache' });
});

test('too many distinct provider reads in flight are refused instead of queued', async () => {
  const { reads } = open({ maxConcurrent: 2 });
  const gate = Promise.withResolvers<string>();
  const first = reads.read({ key: 'a', ...FRESH }, () => gate.promise);
  const second = reads.read({ key: 'b', ...FRESH }, () => gate.promise);
  await expect(
    reads.read({ key: 'c', ...FRESH }, () => gate.promise)
  ).rejects.toMatchObject({ code: 'source_busy' });
  gate.resolve('done');
  await Promise.all([first, second]);
});

test('invalidating a key forces the next read to the provider', async () => {
  const { reads } = open();
  let calls = 0;
  const load = async () => (calls += 1);
  await reads.read({ key: 'k', ...FRESH }, load);
  reads.invalidate('k');
  const second = await reads.read({ key: 'k', ...FRESH }, load);
  expect(second.value).toBe(2);
});
