import { expect, test } from 'bun:test';
import { memoryBudget } from '@pkgs/os-server-ts/memory-budget';
import {
  memoryWorkerCeiling,
  specParallelism,
  specWorkerCeiling,
  testConcurrency,
} from '@pkgs/os-server-ts/test-concurrency';
import { AGENT_FILES, GIB, probe } from './memory-probe-fixture';

test('an 18 GB agent scope on a 64 GB, 24-CPU host gets a safe worker count', () => {
  const budget = memoryBudget(probe(AGENT_FILES, 64 * GIB));
  const workers = specWorkerCeiling(24, budget);
  expect(workers).toBe(4);
  expect(workers * 2 * GIB + 8 * GIB).toBeLessThanOrEqual(budget);
  expect(specWorkerCeiling(24, 64 * GIB)).toBe(16);
  expect(specParallelism({}, probe(AGENT_FILES, 64 * GIB))).toBeLessThanOrEqual(
    4
  );
  expect(
    specParallelism(
      { VERIFY_TEST_CONCURRENCY: '2' },
      probe(AGENT_FILES, 64 * GIB)
    )
  ).toBe(2);
});

test('memory workers keep an 8 GiB reserve and never drop below one', () => {
  expect(memoryWorkerCeiling(64 * GIB)).toBe(28);
  expect(memoryWorkerCeiling(16 * GIB)).toBe(4);
  expect(memoryWorkerCeiling(4 * GIB)).toBe(1);
  for (const bytes of [0, -1, Number.NaN])
    expect(() => memoryWorkerCeiling(bytes)).toThrow('positive integer');
});

test('spec workers scale with CPUs and RAM and never pass the cap', () => {
  expect(specWorkerCeiling(12, 32 * GIB)).toBe(10);
  expect(specWorkerCeiling(64, 256 * GIB)).toBe(16);
  expect(specWorkerCeiling(8, 16 * GIB)).toBe(4);
  expect(specWorkerCeiling(4, 16 * GIB)).toBe(2);
  expect(specWorkerCeiling(2, 8 * GIB)).toBe(1);
  expect(specParallelism({ VERIFY_TEST_CONCURRENCY: '1' })).toBe(1);
  expect(specParallelism({})).toBeGreaterThan(0);
  for (const cpus of [0, -1])
    expect(() => specWorkerCeiling(cpus, 32 * GIB)).toThrow('positive integer');
});

test('explicit test concurrency overrides either runner default', () => {
  expect(testConcurrency({})).toBe(20);
  expect(testConcurrency({}, 2)).toBe(2);
  for (const fallback of [2, 20])
    expect(testConcurrency({ VERIFY_TEST_CONCURRENCY: '1' }, fallback)).toBe(1);
  expect(testConcurrency({ VERIFY_TEST_CONCURRENCY: ' 3 ' })).toBe(3);
  expect(testConcurrency({ VERIFY_TEST_CONCURRENCY: ' ' }, 2)).toBe(2);
  expect(testConcurrency({ VERIFY_TEST_CONCURRENCY: '8' }, 2)).toBe(2);
  for (const ceiling of [0, -1, Number.NaN])
    expect(() => testConcurrency({}, ceiling)).toThrow('positive integer');
});
