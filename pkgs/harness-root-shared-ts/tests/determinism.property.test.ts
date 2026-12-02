// @io-wall-ok clock random
import { describe, expect, test } from 'bun:test';
import {
  AmbientAccessError,
  trapAmbientAccess,
  withoutAmbientAccess,
} from '@pkgs/harness-root-shared-ts/ambient-guard';
import { createVirtualClock } from '@pkgs/harness-root-shared-ts/clock';
import { createRngInternal } from '@pkgs/harness-root-shared-ts/rng';
import { createVirtualScheduler } from '@pkgs/harness-root-shared-ts/scheduler-api';
import { createTraceRecorder } from '@pkgs/harness-root-shared-ts/trace';
import { assertProperty } from '@pkgs/property-shared-ts/assert-property';
import fc from 'fast-check';
import { exampleApp } from './example-app';

const app = exampleApp();

async function walk(seed: number, steps: number) {
  await using run = await app.run({ seed });
  const report = await run.randomActions({ steps });
  return {
    steps: report.steps,
    transitions: report.transitions,
    count: report.count,
  };
}

async function tieOrder(seed: number, tasks: number): Promise<number[]> {
  const clock = createVirtualClock(0);
  const rng = createRngInternal(seed);
  const ports = createVirtualScheduler({
    clock,
    choiceRng: rng._seeded.fork('sched'),
    trace: createTraceRecorder(),
  });
  const order: number[] = [];
  for (let id = 0; id < tasks; id += 1)
    ports.underlying.scheduleAt(0, () => {
      order.push(id);
    });
  await ports.underlying.runFor(0);
  return order;
}

function ascending(values: readonly number[]): number[] {
  return [...values].sort((a, b) => a - b);
}

function identityOrder(tasks: number): number[] {
  return Array.from({ length: tasks }, (_, id) => id);
}

async function expectTieOrderRepeats(
  seed: number,
  tasks: number
): Promise<void> {
  const first = await tieOrder(seed, tasks);
  expect(await tieOrder(seed, tasks)).toEqual(first);
  expect(ascending(first)).toEqual(identityOrder(tasks));
}

describe('the same seed and inputs give the same run (tested, not proven)', () => {
  test('a random walk repeats exactly', async () => {
    await assertProperty(
      'walk repeats',
      fc.asyncProperty(
        fc.integer({ min: 0, max: 2 ** 31 - 1 }),
        fc.integer({ min: 1, max: 40 }),
        async (seed, steps) => {
          expect(await walk(seed, steps)).toEqual(await walk(seed, steps));
        }
      )
    );
  });

  test('replaying a recorded walk reproduces it without a failure', async () => {
    await assertProperty(
      'replay reproduces',
      fc.asyncProperty(
        fc.integer({ min: 0, max: 2 ** 31 - 1 }),
        async (seed) => {
          await using run = await app.run({ seed });
          const recorded = await run.randomActions({ steps: 25 });
          const report = await app.replay(recorded);
          expect(report.ok).toBe(true);
        }
      )
    );
  });

  test('tasks due together run in a seed-chosen order that repeats, and every order is a permutation', async () => {
    await assertProperty(
      'tie order repeats',
      fc.asyncProperty(
        fc.integer({ min: 0, max: 2 ** 31 - 1 }),
        fc.integer({ min: 2, max: 8 }),
        expectTieOrderRepeats
      )
    );
  });

  test('different seeds explore different valid schedules', async () => {
    const orders = new Set<string>();
    for (let seed = 0; seed < 40; seed += 1)
      orders.add((await tieOrder(seed, 5)).join(','));
    expect(orders.size).toBeGreaterThan(1);
  });
});

describe('a run reaches for no ambient time, entropy or network', () => {
  test('a seeded walk and its tie-breaking run under the trap', async () => {
    await withoutAmbientAccess(async () => {
      await walk(5, 30);
      await tieOrder(5, 6);
    });
  });

  test('the trap throws on each guarded API and restores them afterwards', () => {
    const before = [Date.now, Math.random, performance.now];
    const trap = trapAmbientAccess();
    expect(() => Date.now()).toThrow(AmbientAccessError);
    expect(() => Math.random()).toThrow(AmbientAccessError);
    expect(() => performance.now()).toThrow(AmbientAccessError);
    expect(() => crypto.randomUUID()).toThrow(AmbientAccessError);
    expect(trap.attempts()).toEqual([
      'Date.now',
      'Math.random',
      'performance.now',
      'crypto.randomUUID',
    ]);
    trap.release();
    expect([Date.now, Math.random, performance.now]).toEqual(before);
  });

  test('record mode lets the call through and reports it', () => {
    using trap = trapAmbientAccess({ mode: 'record' });
    expect(typeof Date.now()).toBe('number');
    expect(trap.attempts()).toEqual(['Date.now']);
  });
});
