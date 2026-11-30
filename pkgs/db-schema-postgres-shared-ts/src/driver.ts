import type { ServerOperation } from '@pkgs/db-schema-root-shared-ts/operations';
import { planServer } from '@pkgs/db-schema-root-shared-ts/plan-server';
import type { Schema } from '@pkgs/db-schema-root-shared-ts/types';
import type {
  PostgresSqlClient,
  SqlClient,
} from '@pkgs/sql-client-root-shared-ts/interface';
import sql, { ident, raw } from '@pkgs/sql-root-shared-ts/sql';
import {
  advisoryLockSql,
  advisoryUnlockSql,
  createSchemaSql,
  readPostgresCatalog,
} from './catalog';
import { emitServerOperation, isConcurrentlyUnsupportedError } from './emit';

export const BACKFILL_BATCH_ROWS = 1000;

export type PostgresDriverOptions = {
  readonly skipAdvisoryLock?: boolean;
  readonly alreadyInTransaction?: boolean;
  readonly indexPhase?: 'inline' | 'skip' | 'only';
};

export type PostgresDriver = {
  reconcile(): Promise<void>;
};

type IndexOp = Extract<
  ServerOperation,
  { kind: 'create_index' | 'drop_index' }
>;

const TABLE_TX_KINDS = new Set<ServerOperation['kind']>([
  'create_table',
  'add_column',
  'backfill',
  'drop_not_null',
  'widen_integer',
  'drop_default',
]);

async function runIndexOp(
  client: PostgresSqlClient,
  op: IndexOp,
  concurrently: boolean
): Promise<void> {
  if (!concurrently) {
    await client.run(emitServerOperation(op, { concurrently: false }));
    return;
  }
  try {
    await client.run(emitServerOperation(op));
  } catch (err) {
    if (!isConcurrentlyUnsupportedError(err)) throw err;
    await client.run(emitServerOperation(op, { concurrently: false }));
  }
}

async function runBatchedBackfill(
  client: SqlClient,
  table: string,
  column: string,
  expression: string
): Promise<void> {
  let cursor: string | null = null;
  for (;;) {
    const batch: readonly { id: string }[] =
      cursor === null
        ? await client.query<{ id: string }>(
            sql`SELECT id FROM ${ident(table)} WHERE ${ident(column)} IS NULL ORDER BY id LIMIT ${BACKFILL_BATCH_ROWS}`
          )
        : await client.query<{ id: string }>(
            sql`SELECT id FROM ${ident(table)} WHERE ${ident(column)} IS NULL AND id > ${cursor} ORDER BY id LIMIT ${BACKFILL_BATCH_ROWS}`
          );
    if (batch.length === 0) return;
    const first = batch[0]!.id;
    const last = batch[batch.length - 1]!.id;
    await client.run(
      sql`UPDATE ${ident(table)} SET ${ident(column)} = ${raw(expression)} WHERE id >= ${first} AND id <= ${last} AND ${ident(column)} IS NULL`
    );
    cursor = last;
  }
}

export function postgres(
  schema: Schema,
  client: PostgresSqlClient,
  options?: PostgresDriverOptions
): PostgresDriver {
  const skipAdvisoryLock = options?.skipAdvisoryLock ?? false;
  const alreadyInTransaction = options?.alreadyInTransaction ?? false;
  const indexPhase = options?.indexPhase ?? 'inline';
  const planSelection =
    indexPhase === 'only' ? 'index' : indexPhase === 'skip' ? 'table' : 'all';

  return {
    async reconcile(): Promise<void> {
      const schemaName = client.dbScope.schema;
      const declared = schema._declared;

      if (!skipAdvisoryLock) {
        await client.query(advisoryLockSql());
      }
      try {
        await client.run(createSchemaSql(schemaName));

        const catalog = await readPostgresCatalog(client, declared);
        const plan = planServer(declared, catalog, {
          operations: planSelection,
        });
        if (!plan.ok) {
          const detail = plan.drift
            .map((d) => `${d.path}: ${d.message}`)
            .join('\n');
          throw new Error(`db-schema postgres reconcile drift:\n${detail}`);
        }

        const tableOps = plan.operations.filter((o) =>
          TABLE_TX_KINDS.has(o.kind)
        );
        const indexOps = plan.operations.filter(
          (o): o is IndexOp =>
            o.kind === 'create_index' || o.kind === 'drop_index'
        );

        if (tableOps.length > 0) {
          const runTableOps = async (tx: SqlClient): Promise<void> => {
            for (const op of tableOps) {
              if (op.kind === 'backfill') {
                await runBatchedBackfill(
                  tx,
                  op.table,
                  op.column,
                  op.expression
                );
                continue;
              }
              await tx.run(emitServerOperation(op, { concurrently: false }));
            }
          };
          if (alreadyInTransaction) {
            await runTableOps(client);
          } else {
            await client.transaction(async (tx) => {
              await runTableOps(tx);
            });
          }
        }

        const concurrently = !alreadyInTransaction;
        for (const op of indexOps) {
          await runIndexOp(client, op, concurrently);
        }
      } finally {
        if (!skipAdvisoryLock) {
          await client.query(advisoryUnlockSql());
        }
      }
    },
  };
}
