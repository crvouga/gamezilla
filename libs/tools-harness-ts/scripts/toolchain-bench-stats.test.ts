import { expect, test } from 'bun:test';
import { asRecord } from './json-checks';
import { BENCH_CASES } from './toolchain-bench-cases';
import {
  type BenchSample,
  budgetBreaches,
  median,
  summarize,
  throughputPerMinute,
} from './toolchain-bench-stats';

function sample(wallMs: number, cpuMs: number, peakRssMb: number): BenchSample {
  return { wallMs, cpuMs, peakRssMb, processes: 3, exitCode: 0 };
}

test('the median ignores a single slow outlier', () => {
  expect(median([10, 1000, 12])).toBe(12);
  expect(median([10, 20])).toBe(15);
  expect(median([])).toBe(0);
});

test('a summary reports the median cost and the widest process tree', () => {
  expect(
    summarize([
      sample(100, 400, 50),
      sample(900, 5000, 80),
      sample(120, 410, 60),
    ])
  ).toEqual({ runs: 3, wallMs: 120, cpuMs: 410, peakRssMb: 60, processes: 3 });
});

test('a budget names each metric it exceeds and every case needs one', () => {
  const summary = summarize([sample(5000, 400, 900)]);
  expect(
    budgetBreaches('tc', summary, { wallMs: 2000, cpuMs: 1000, peakRssMb: 500 })
  ).toEqual([
    'tc wallMs 5000 exceeds its budget 2000',
    'tc peakRssMb 900 exceeds its budget 500',
  ]);
  expect(budgetBreaches('tc', summary, undefined)).toEqual([
    'tc has no budget in toolchain-budgets.json',
  ]);
});

test('throughput is runs per minute across instances', () => {
  expect(throughputPerMinute(4, 2000)).toBe(120);
  expect(throughputPerMinute(1, 0)).toBe(0);
});

test('every benchmark case has a unique id and a budget', async () => {
  const budgets = asRecord(
    await Bun.file(
      new URL('../toolchain-budgets.json', import.meta.url)
    ).json(),
    'toolchain-budgets.json'
  );
  const ids = BENCH_CASES.map((benchCase) => benchCase.id);
  expect(new Set(ids).size).toBe(ids.length);
  expect(Object.keys(budgets).sort()).toEqual([...ids].sort());
});
