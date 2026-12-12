// @io-wall-ok process environment
import { availableParallelism } from 'node:os';
import { HOST_PROBE, type MemoryProbe, memoryBudget } from './memory-budget';

const GIB = 1024 * 1024 * 1024;
const WORKER_RESERVE_BYTES = 8 * GIB;
const WORKER_BYTES = 2 * GIB;
const WORKER_CAP = 16;

export function memoryWorkerCeiling(budgetBytes: number): number {
  if (!Number.isSafeInteger(budgetBytes) || budgetBytes < 1)
    throw new Error('Memory size must be a positive integer');
  const spare = Math.max(0, budgetBytes - WORKER_RESERVE_BYTES);
  return Math.max(1, Math.floor(spare / WORKER_BYTES));
}

export function testConcurrency(env: NodeJS.ProcessEnv, fallback = 20): number {
  if (!Number.isSafeInteger(fallback) || fallback < 1)
    throw new Error('Test concurrency ceiling must be a positive integer');
  const value = env['VERIFY_TEST_CONCURRENCY']?.trim();
  if (!value) return fallback;
  const count = Number(value);
  if (!Number.isSafeInteger(count) || count < 1)
    throw new Error('VERIFY_TEST_CONCURRENCY must be a positive integer');
  return Math.min(fallback, count);
}

export function specWorkerCeiling(cpus: number, budgetBytes: number): number {
  if (!Number.isSafeInteger(cpus) || cpus < 1)
    throw new Error('CPU count must be a positive integer');
  const byCpu = Math.max(1, cpus - 2);
  return Math.min(WORKER_CAP, byCpu, memoryWorkerCeiling(budgetBytes));
}

export function specParallelism(
  env: NodeJS.ProcessEnv,
  probe: MemoryProbe = HOST_PROBE
): number {
  return testConcurrency(
    env,
    specWorkerCeiling(availableParallelism(), memoryBudget(probe))
  );
}

if (import.meta.main)
  process.stdout.write(
    `${testConcurrency(process.env, Number(process.argv[2] ?? '20'))}\n`
  );
