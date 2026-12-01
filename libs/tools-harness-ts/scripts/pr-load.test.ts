import { expect, test } from 'bun:test';
import { memoryFraction, parseGateLog, turboConcurrency } from './pr-load';

test('the gate log yields phase timings and task counts', () => {
  const log =
    'turbo-ci-run: 12 tasks — 9 cached, 3 to execute\nturbo-ci-run: finished in 4.0s (plan 0.2s, turbo 3.1s)';
  expect(parseGateLog(log)).toEqual({
    phases: { plan: 0.2, turbo: 3.1 },
    counts: { tasks: 12, hits: 9, misses: 3 },
  });
  expect(parseGateLog('nothing')).toEqual({ phases: {}, counts: {} });
});

test('memory use is the share of total that is not available', () => {
  expect(
    memoryFraction('MemTotal:       1000 kB\nMemAvailable:    250 kB\n')
  ).toBe(0.75);
});

test('concurrency leaves two gibibytes per slot and one slot of headroom', () => {
  const gib = 1024 ** 3;
  expect(turboConcurrency(8, 16 * gib)).toBe(7);
  expect(turboConcurrency(2, 16 * gib)).toBe(2);
  expect(turboConcurrency(8, 1 * gib)).toBe(1);
});
