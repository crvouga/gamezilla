import type { Timers } from '@pkgs/clock-shared-ts/types';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import type { BlobStore } from '@pkgs/sync-engine-results-shared-ts/blob-ref';
import type {
  ExecuteCtx,
  ExecuteEnv,
  MutationExecutor,
  MutationExecutorRegistry,
} from '@pkgs/sync-engine-results-shared-ts/mutation-executor';
import { isActionRequired } from '@pkgs/sync-engine-results-shared-ts/mutation-executor';
import { MAX_OPERATION_RESULT_BYTES } from '@pkgs/sync-engine-results-shared-ts/operation-outcome';
import { canonicalJson } from '@pkgs/sync-engine-shared-ts/canonical';
import { isMutationError } from '@pkgs/sync-engine-shared-ts/failures';
import type {
  MutationAuthorize,
  MutationEnv,
  MutationRegistry,
} from '@pkgs/sync-engine-shared-ts/mutations-types';
import { isServerMutation } from '@pkgs/sync-engine-shared-ts/mutations-types';
import { parseStandardSchema } from '@pkgs/sync-engine-shared-ts/standard-schema';
import type { CreateId } from '@pkgs/uuid-shared-ts/create-id';
import { blobReaderFor, unavailableBlobReader } from './blob-claims';
import { OperationFault } from './operation-errors';
import { operationHandle } from './operation-steps';
import type { OperationFinish, OperationRow } from './operation-store';
import {
  claimDueOperations,
  countSteps,
  finishOperation,
  scrubExpiredActions,
} from './operation-store';
import { pruneBlobs } from './prune-blobs';

const DEFAULT_OPERATION_LEASE_MS = 60_000;
const DEFAULT_ATTEMPT_TIMEOUT_MS = 25_000;
const DEFAULT_UNKNOWN_OUTCOME_ATTEMPTS = 6;
const DEFAULT_OPERATION_BACKOFF_MS: readonly number[] = [
  1_000, 5_000, 15_000, 60_000, 300_000,
];

export type OperationNotice = {
  readonly actorId: string;
  readonly mutationId: string;
};

export type OperationWorkerDeps = {
  readonly db: SqlClient;
  readonly mutations: MutationRegistry;
  readonly executors: MutationExecutorRegistry;
  readonly now: () => number;
  readonly createId: CreateId;
  readonly timers: Timers;
  readonly workerId: string;
  readonly blobs?: BlobStore;
  readonly authorize?: MutationAuthorize;
  readonly notify?: (notice: OperationNotice) => Promise<void>;
  readonly leaseMs?: number;
  readonly attemptTimeoutMs?: number;
  readonly unknownOutcomeAttempts?: number;
  readonly backoffMs?: readonly number[];
  readonly limit?: number;
};

export type OperationWorker = {
  readonly runDue: () => Promise<{ readonly processed: number }>;
};

class AttemptTimedOut extends Error {
  constructor() {
    super('The operation attempt timed out.');
    this.name = 'AttemptTimedOut';
  }
}

function withTimeout<T>(
  timers: Timers,
  ms: number,
  run: () => Promise<T>
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const handle = timers.setTimeout(() => reject(new AttemptTimedOut()), ms);
    run().then(
      (value) => {
        timers.clearTimeout(handle);
        resolve(value);
      },
      (error: unknown) => {
        timers.clearTimeout(handle);
        reject(error);
      }
    );
  });
}

function executeEnv(deps: OperationWorkerDeps, row: OperationRow): ExecuteEnv {
  return {
    actorId: row.actor_id,
    deviceId: row.device_id,
    accountId: row.account_id,
    isAnon: row.is_anon === 1 || row.is_anon === true,
    now: () => new Date(deps.now()),
  };
}

function mutationEnv(
  deps: OperationWorkerDeps,
  row: OperationRow
): MutationEnv {
  return { ...executeEnv(deps, row), createId: deps.createId };
}

function backoffFor(deps: OperationWorkerDeps, attempts: number): number {
  const schedule = deps.backoffMs ?? DEFAULT_OPERATION_BACKOFF_MS;
  return (
    schedule[Math.min(Math.max(attempts, 1), schedule.length) - 1] ?? 1_000
  );
}

async function revalidate(
  deps: OperationWorkerDeps,
  row: OperationRow,
  executor: MutationExecutor<unknown, unknown>,
  args: unknown
): Promise<OperationFinish | null> {
  if (deps.now() >= Date.parse(row.expires_at))
    return {
      kind: 'rejected',
      code: 'OPERATION_EXPIRED',
      message: 'The request expired before it could be carried out.',
    };
  try {
    await deps.authorize?.({
      name: row.name,
      args,
      tx: deps.db,
      env: mutationEnv(deps, row),
      serverNow: () => new Date(deps.now()),
    });
    await executor.authorize?.(
      { db: deps.db, env: executeEnv(deps, row) },
      args
    );
  } catch (error) {
    if (!isMutationError(error)) throw error;
    return { kind: 'rejected', code: error.code, message: error.message };
  }
  return null;
}

async function settledOutput(
  deps: OperationWorkerDeps,
  row: OperationRow,
  executor: MutationExecutor<unknown, unknown>,
  output: unknown
): Promise<OperationFinish> {
  const contract = executor.contract;
  const actionRequired = isActionRequired(output);
  const parsed = await parseStandardSchema(
    contract.result,
    actionRequired ? output.result : output
  );
  if (!parsed.ok) return { kind: 'unresolved', reason: 'invalid_result' };
  const result = canonicalJson(parsed.value);
  if (new TextEncoder().encode(result).byteLength > MAX_OPERATION_RESULT_BYTES)
    return { kind: 'unresolved', reason: 'result_too_large' };
  if (!actionRequired) return { kind: 'succeeded', result };
  if (contract.action === undefined)
    return { kind: 'unresolved', reason: 'undeclared_action' };
  return {
    kind: 'needs_action',
    result,
    action: {
      kind: contract.action.kind,
      url: output.url,
      expiresAtMs: deps.now() + contract.action.lifetimeMs,
    },
    deviceId: contract.action.audience === 'device' ? row.device_id : null,
  };
}

function faultFinish(
  deps: OperationWorkerDeps,
  row: OperationRow,
  fault: OperationFault
): OperationFinish {
  const { failure } = fault;
  switch (failure.kind) {
    case 'rejected':
      return { kind: 'rejected', code: failure.code, message: fault.message };
    case 'unresolved':
      return { kind: 'unresolved', reason: failure.reason };
    case 'continue':
      return { kind: 'continuing' };
    case 'retry':
      return {
        kind: 'retrying',
        reason: failure.reason,
        retryAtMs:
          deps.now() + (failure.retryAfterMs ?? backoffFor(deps, row.attempts)),
      };
  }
}

function failureOf(
  deps: OperationWorkerDeps,
  row: OperationRow,
  error: unknown
): OperationFinish {
  if (error instanceof OperationFault) return faultFinish(deps, row, error);
  if (isMutationError(error))
    return { kind: 'rejected', code: error.code, message: error.message };
  const limit = deps.unknownOutcomeAttempts ?? DEFAULT_UNKNOWN_OUTCOME_ATTEMPTS;
  if (row.attempts >= limit)
    return { kind: 'unresolved', reason: 'unknown_outcome' };
  return {
    kind: 'retrying',
    reason: 'reconciling',
    retryAtMs: deps.now() + backoffFor(deps, row.attempts),
  };
}

function executeCtxOf(
  deps: OperationWorkerDeps,
  row: OperationRow,
  handle: ExecuteCtx['operation']
): ExecuteCtx {
  return {
    db: deps.db,
    env: executeEnv(deps, row),
    sql: deps.db,
    operation: handle,
    blobs:
      deps.blobs === undefined
        ? unavailableBlobReader()
        : blobReaderFor({
            db: deps.db,
            store: deps.blobs,
            mutationId: row.mutation_id,
          }),
  };
}

async function attempt(
  deps: OperationWorkerDeps,
  row: OperationRow
): Promise<OperationFinish> {
  const contract = deps.mutations[row.name];
  const executor = deps.executors[row.name];
  if (
    contract === undefined ||
    !isServerMutation(contract) ||
    executor === undefined
  )
    return {
      kind: 'rejected',
      code: 'UNKNOWN_OPERATION',
      message: 'This operation is no longer available.',
    };
  const parsedArgs = await parseStandardSchema(
    contract.args,
    JSON.parse(row.args)
  );
  if (!parsedArgs.ok)
    return {
      kind: 'rejected',
      code: 'INVALID_ARGS',
      message: 'The stored request is no longer valid.',
    };
  const args: unknown = parsedArgs.value;
  const effectsStarted = (await countSteps(deps.db, row.mutation_id)) > 0;
  if (!effectsStarted) {
    const refused = await revalidate(deps, row, executor, args);
    if (refused !== null) return refused;
  }
  const handle = operationHandle({
    db: deps.db,
    now: deps.now,
    createId: deps.createId,
    mutationId: row.mutation_id,
    attempt: row.attempts,
  });
  const output = await withTimeout(
    deps.timers,
    deps.attemptTimeoutMs ?? DEFAULT_ATTEMPT_TIMEOUT_MS,
    () => executor.execute(executeCtxOf(deps, row, handle), args)
  );
  return settledOutput(deps, row, executor, output);
}

async function runOne(
  deps: OperationWorkerDeps,
  row: OperationRow,
  token: string
): Promise<void> {
  let finish: OperationFinish;
  try {
    finish = await attempt(deps, row);
  } catch (error) {
    finish = failureOf(deps, row, error);
  }
  const fenced = await finishOperation(
    deps.db,
    { mutationId: row.mutation_id, token, nowMs: deps.now() },
    finish
  );
  if (fenced)
    await deps.notify?.({ actorId: row.actor_id, mutationId: row.mutation_id });
}

export function createOperationWorker(
  deps: OperationWorkerDeps
): OperationWorker {
  return {
    async runDue() {
      await scrubExpiredActions(deps.db, deps.now());
      const token = `${deps.workerId}:${deps.createId()}`;
      const claimed = await claimDueOperations(deps.db, {
        nowMs: deps.now(),
        token,
        leaseMs: deps.leaseMs ?? DEFAULT_OPERATION_LEASE_MS,
        limit: deps.limit ?? 8,
      });
      await Promise.all(claimed.map((row) => runOne(deps, row, token)));
      if (deps.blobs !== undefined)
        await pruneBlobs({ db: deps.db, store: deps.blobs, now: deps.now });
      return { processed: claimed.length };
    },
  };
}
