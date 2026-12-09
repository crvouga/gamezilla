import type { SqlTx } from '@pkgs/sql-client-root-shared-ts/interface';
import { propagateRequestMeta } from '@pkgs/sql-client-root-shared-ts/statement-cache';

const CAUSATION = Symbol('outbox-causation');
type CausalTransaction = SqlTx & { readonly [CAUSATION]?: string };

export function withOutboxCausation(
  tx: SqlTx,
  causationId: string | null
): SqlTx {
  if (causationId === null) return tx;
  const scoped: CausalTransaction = {
    query: (query) => tx.query(query),
    run: (query) => tx.run(query),
    [CAUSATION]: causationId,
  };
  return propagateRequestMeta(tx, scoped);
}

export function outboxCausation(tx: SqlTx): string | null {
  if (!(CAUSATION in tx)) return null;
  const causation = tx[CAUSATION];
  return typeof causation === 'string' ? causation : null;
}
