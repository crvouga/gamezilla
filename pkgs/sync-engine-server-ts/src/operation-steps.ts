import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import type {
  OperationHandle,
  StepEffect,
} from '@pkgs/sync-engine-results-shared-ts/mutation-executor';
import { MAX_OPERATION_RESULT_BYTES } from '@pkgs/sync-engine-results-shared-ts/operation-outcome';
import { canonicalJson } from '@pkgs/sync-engine-shared-ts/canonical';
import { parseStandardSchema } from '@pkgs/sync-engine-shared-ts/standard-schema';
import type { CreateId } from '@pkgs/uuid-shared-ts/create-id';
import { isNotPerformed, leaveOperationUnresolved } from './operation-errors';
import {
  clearStartedStep,
  completeStep,
  readStep,
  startStep,
} from './operation-store';

const DEFAULT_IDEMPOTENCY_WINDOW_MS = 24 * 60 * 60 * 1000;

export type StepRuntime = {
  readonly db: SqlClient;
  readonly now: () => number;
  readonly createId: CreateId;
  readonly mutationId: string;
  readonly attempt: number;
};

function encodedResult(value: unknown): string {
  const text = canonicalJson(value);
  if (new TextEncoder().encode(text).byteLength > MAX_OPERATION_RESULT_BYTES)
    throw leaveOperationUnresolved(
      'step_result_too_large',
      'A step result exceeds its byte bound.'
    );
  return text;
}

async function parseStored<T>(
  effect: StepEffect<T>,
  stored: string
): Promise<T> {
  const parsed = await parseStandardSchema(effect.result, JSON.parse(stored));
  if (!parsed.ok)
    throw leaveOperationUnresolved(
      'invalid_step_result',
      'A recorded step result no longer satisfies its schema.'
    );
  return parsed.value;
}

async function reconcileStarted<T>(
  runtime: StepRuntime,
  key: string,
  effect: StepEffect<T>,
  startedAtMs: number
): Promise<{ readonly value: T } | null> {
  const idempotencyKey = `${runtime.mutationId}:${key}`;
  if (effect.reconcile !== undefined) {
    const found = await effect.reconcile(idempotencyKey);
    return found.found ? { value: found.value } : null;
  }
  const windowMs = effect.idempotencyWindowMs ?? DEFAULT_IDEMPOTENCY_WINDOW_MS;
  if (runtime.now() - startedAtMs >= windowMs)
    throw leaveOperationUnresolved(
      'idempotency_window_expired',
      'The provider no longer deduplicates this effect and its outcome is unknown.'
    );
  return null;
}

async function recordDone<T>(
  runtime: StepRuntime,
  key: string,
  value: T
): Promise<T> {
  await completeStep(runtime.db, {
    mutationId: runtime.mutationId,
    stepKey: key,
    result: encodedResult(value),
    nowMs: runtime.now(),
  });
  return value;
}

async function performStep<T>(
  runtime: StepRuntime,
  key: string,
  effect: StepEffect<T>
): Promise<T> {
  const idempotencyKey = `${runtime.mutationId}:${key}`;
  let value: unknown;
  try {
    value = await effect.run(idempotencyKey);
  } catch (error) {
    if (isNotPerformed(error))
      await clearStartedStep(runtime.db, runtime.mutationId, key);
    throw error;
  }
  const parsed = await parseStandardSchema(effect.result, value);
  if (!parsed.ok)
    throw leaveOperationUnresolved(
      'invalid_step_result',
      'A provider result does not satisfy its schema.'
    );
  return recordDone(runtime, key, parsed.value);
}

async function runStep<T>(
  runtime: StepRuntime,
  key: string,
  effect: StepEffect<T>
): Promise<T> {
  const existing = await readStep(runtime.db, runtime.mutationId, key);
  if (existing?.status === 'done' && existing.result !== null)
    return parseStored(effect, existing.result);
  if (existing !== undefined) {
    const reconciled = await reconcileStarted(
      runtime,
      key,
      effect,
      Date.parse(existing.started_at)
    );
    if (reconciled !== null) return recordDone(runtime, key, reconciled.value);
  }
  await startStep(runtime.db, {
    id: runtime.createId(),
    mutationId: runtime.mutationId,
    stepKey: key,
    idempotencyKey: `${runtime.mutationId}:${key}`,
    nowMs: runtime.now(),
  });
  return performStep(runtime, key, effect);
}

export function operationHandle(runtime: StepRuntime): OperationHandle {
  return {
    id: runtime.mutationId,
    attempt: runtime.attempt,
    idempotencyKey: runtime.mutationId,
    step: (key, effect) => runStep(runtime, key, effect),
  };
}
