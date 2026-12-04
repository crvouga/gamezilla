import { describe, expect, test } from 'bun:test';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { fetchWithRetry } from '@pkgs/async-root-shared-ts/fetch-with-retry';
import {
  createHarnessClock,
  type HarnessClock,
} from '@pkgs/clock-shared-ts/harness-clock';
import type { HttpFetch } from '@pkgs/http-client-shared-ts/types';
import { assertProperty } from '@pkgs/property-shared-ts/assert-property';
import fc from 'fast-check';

type Attempt = { kind: 'status'; status: number } | { kind: 'throw' };

type Settled = { ok: Response } | { err: unknown };

type SettlementObserver = { settled: Settled | null };

type ModelOutcome = ReturnType<typeof model>;

const MAX_SCHEDULER_STEPS = 50;

const arbAttempt: fc.Arbitrary<Attempt> = fc.oneof(
  fc
    .constantFrom(200, 204, 404, 499, 500, 502, 503)
    .map((status) => ({ kind: 'status', status }) as const),
  fc.constant({ kind: 'throw' } as const)
);

const isRetryable = (a: Attempt): boolean =>
  a.kind === 'throw' || a.status >= 500;

function model(script: readonly Attempt[], attempts: number, delayMs: number) {
  let calls = 0;
  const delays: number[] = [];
  for (let attempt = 1; attempt <= attempts; attempt++) {
    const a = present(script[attempt - 1], 'script[attempt - 1]');
    calls += 1;
    if (!isRetryable(a) || attempt === attempts)
      return { calls, delays, last: a };
    delays.push(delayMs * attempt);
  }
  throw new Error('unreachable: attempts >= 1');
}

async function drainMicrotasks(done: () => boolean, pending: () => number) {
  for (let i = 0; i < 50 && !done() && pending() === 0; i++) {
    await Promise.resolve();
  }
}

function scriptedFetch(
  script: readonly Attempt[],
  counter: { calls: number }
): HttpFetch {
  return async () => {
    const a = present(script[counter.calls], 'script[calls]');
    counter.calls += 1;
    if (a.kind === 'throw') throw new Error(`net:${counter.calls}`);
    return new Response(null, { status: a.status });
  };
}

function observeSettlement(promise: Promise<Response>): SettlementObserver {
  const observer: SettlementObserver = { settled: null };
  promise.then(
    (ok) => {
      observer.settled = { ok };
    },
    (err: unknown) => {
      observer.settled = { err };
    }
  );
  return observer;
}

function okStatus(settled: Settled | null): number | undefined {
  return settled !== null && 'ok' in settled ? settled.ok.status : undefined;
}

function expectOutcome(settled: Settled | null, expected: ModelOutcome) {
  if (expected.last.kind === 'throw') {
    expect(settled).toEqual({ err: new Error(`net:${expected.calls}`) });
    return;
  }
  expect(okStatus(settled)).toBe(expected.last.status);
}

async function advanceUntilSettled(
  clock: HarnessClock,
  observer: SettlementObserver
): Promise<number[]> {
  const observedDelays: number[] = [];
  const pending = (): number => clock.pendingOneShotCount();
  for (let step = 0; step < MAX_SCHEDULER_STEPS; step++) {
    await drainMicrotasks(() => observer.settled !== null, pending);
    if (observer.settled !== null) break;
    const due = clock.nextDueAt();
    expect(due).not.toBeNull();
    const dueAt = present(due, 'due');
    observedDelays.push(dueAt - clock.now());
    clock.advance(dueAt - clock.now());
  }
  return observedDelays;
}

async function checkRetryModelRun(
  attempts: number,
  delayMs: number,
  script: Attempt[]
): Promise<void> {
  const { clock, timers } = createHarnessClock();
  const counter = { calls: 0 };
  const observer = observeSettlement(
    fetchWithRetry('https://x.test/', undefined, {
      attempts,
      delayMs,
      fetch: scriptedFetch(script, counter),
      timers,
    })
  );
  const expected = model(script, attempts, delayMs);
  const observedDelays = await advanceUntilSettled(clock, observer);
  expect(counter.calls).toBe(expected.calls);
  expect(observedDelays).toEqual(expected.delays);
  expectOutcome(observer.settled, expected);
}

describe('fetchWithRetry model', () => {
  test('fetch count, linear backoff and final outcome agree with the model', async () => {
    await assertProperty(
      'retry model',
      fc.asyncProperty(
        fc.integer({ min: 1, max: 5 }),
        fc.integer({ min: 0, max: 50 }),
        fc.array(arbAttempt, { minLength: 5, maxLength: 5 }),
        checkRetryModelRun
      )
    );
  });

  test('spec: defaults are 3 attempts with 2000 ms linear backoff', async () => {
    const { clock, timers } = createHarnessClock();
    let calls = 0;
    const fetch: HttpFetch = async () => {
      calls += 1;
      return new Response(null, { status: 503 });
    };
    const p = fetchWithRetry('https://x.test/', undefined, { fetch, timers });
    const delays: number[] = [];
    for (let step = 0; step < 10 && calls < 3; step++) {
      await drainMicrotasks(
        () => false,
        () => clock.pendingOneShotCount()
      );
      const due = clock.nextDueAt();
      if (due === null) continue;
      delays.push(due - clock.now());
      clock.advance(due - clock.now());
    }
    expect((await p).status).toBe(503);
    expect(delays).toEqual([2000, 4000]);
  });
});
