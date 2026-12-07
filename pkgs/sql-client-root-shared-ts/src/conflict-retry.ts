import type { SqlClient } from './interface';
import { propagateRequestMeta } from './statement-cache';
import { isTransientConflict } from './transient-conflict';

export const CONFLICT_RETRY_ATTEMPTS = 6;
const BASE_BACKOFF_MS = 25;
const MAX_BACKOFF_MS = 400;

export type ConflictBackoff = {
  readonly wait: (ms: number) => Promise<void>;
  readonly random: () => number;
};

export function backoffWindowMs(attempt: number): number {
  return Math.min(MAX_BACKOFF_MS, BASE_BACKOFF_MS * 2 ** (attempt - 1));
}

const RETRYING = Symbol('retries-conflicting-transactions');

function retriesConflicts(client: SqlClient): boolean {
  return RETRYING in client && client[RETRYING] === true;
}

export async function withConflictRetry<T>(
  work: () => Promise<T>,
  backoff?: ConflictBackoff
): Promise<T> {
  for (let attempt = 1; attempt < CONFLICT_RETRY_ATTEMPTS; attempt += 1) {
    try {
      return await work();
    } catch (error) {
      if (!isTransientConflict(error)) throw error;
      if (backoff !== undefined)
        await backoff.wait(
          Math.floor(backoff.random() * backoffWindowMs(attempt))
        );
    }
  }
  return work();
}

export async function retryConflictingTransaction<T>(
  db: SqlClient,
  body: (tx: SqlClient) => Promise<T>
): Promise<T> {
  if (retriesConflicts(db)) return db.transaction(body);
  return withConflictRetry(() => db.transaction(body));
}

export function retryingConflicts(
  client: SqlClient,
  backoff: ConflictBackoff
): SqlClient {
  const retrying: SqlClient = {
    ...('dbScope' in client && client.dbScope !== undefined
      ? { dbScope: client.dbScope }
      : {}),
    connect: () => client.connect(),
    disconnect: () => client.disconnect(),
    query: (query) => client.query(query),
    run: (query) => client.run(query),
    prepare: (query) => client.prepare(query),
    transaction: (fn, mode) =>
      withConflictRetry(
        () =>
          client.transaction(
            (tx) => fn(propagateRequestMeta(client, tx)),
            mode
          ),
        backoff
      ),
  };
  return propagateRequestMeta(
    client,
    Object.assign(retrying, { [RETRYING]: true as const })
  );
}

export function timerBackoff(input: {
  readonly setTimeout: (fn: () => void, ms: number) => unknown;
  readonly random: () => number;
}): ConflictBackoff {
  return {
    wait: (ms) =>
      new Promise<void>((resolve) => {
        input.setTimeout(resolve, ms);
      }),
    random: input.random,
  };
}
