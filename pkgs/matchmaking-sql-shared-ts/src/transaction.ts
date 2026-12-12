import type {
  SqlClient,
  SqlTx,
} from '@pkgs/sql-client-root-shared-ts/interface';

const MAX_ATTEMPTS = 8;

export class StaleMatchCandidates extends Error {}

function isRetryableConflict(cause: unknown): boolean {
  if (cause instanceof StaleMatchCandidates) return true;
  if (typeof cause !== 'object' || cause === null || !('code' in cause))
    return false;
  return cause.code === '40001' || cause.code === '40P01';
}

export async function matchmakingTransaction<T>(
  db: SqlClient,
  body: (tx: SqlTx) => Promise<T>
): Promise<T> {
  for (let attempt = 1; attempt < MAX_ATTEMPTS; attempt += 1) {
    try {
      return await db.transaction(body);
    } catch (cause) {
      if (!isRetryableConflict(cause)) throw cause;
    }
  }
  return db.transaction(body);
}
