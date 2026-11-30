import { retryConflictingTransaction } from '@pkgs/sql-client-root-shared-ts/conflict-retry';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';

export async function retryMutationTransaction<T>(
  db: SqlClient,
  body: (tx: SqlClient) => Promise<T>
): Promise<T> {
  return retryConflictingTransaction(db, body);
}
