import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';

export const MAX_NESTED_TRANSACTIONS = 8;

export type TransactionWrap = (tx: SqlClient) => SqlClient;

function nestedTooDeep(): never {
  throw new Error(
    `harness: transactions nested deeper than ${MAX_NESTED_TRANSACTIONS}`
  );
}

export function wrapNestedTransactions(
  wrapLevel: (tx: SqlClient, inner: TransactionWrap) => SqlClient
): TransactionWrap {
  let wrap: TransactionWrap = () => nestedTooDeep();
  for (let depth = 0; depth < MAX_NESTED_TRANSACTIONS; depth++) {
    const inner = wrap;
    wrap = (tx) => wrapLevel(tx, inner);
  }
  return wrap;
}
