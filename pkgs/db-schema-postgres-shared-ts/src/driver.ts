import { present } from '@pkgs/assert-root-shared-ts/present';
import { printBackfillExpression } from '@pkgs/db-schema-root-shared-ts/backfill-expression';
import type {
  SealedPlan,
  ServerOperation,
} from '@pkgs/db-schema-root-shared-ts/operations';
import { planServer } from '@pkgs/db-schema-root-shared-ts/plan-server';
import { assertSealedPlan } from '@pkgs/db-schema-root-shared-ts/sealed-plan';
import type {
  IntrospectedCatalog,
  ReadonlyDeclaredSchema,
  Schema,
} from '@pkgs/db-schema-root-shared-ts/types';
import type {
  PostgresSqlClient,
  SqlClient,
} from '@pkgs/sql-client-root-shared-ts/interface';
import sql, { ident, raw } from '@pkgs/sql-root-shared-ts/sql';
import {
  mapSqlPerTable,
  retrySqlBounded,
} from '@pkgs/sql-root-shared-ts/sql-batches';
import {
  createSchemaSql,
  readPostgresCatalog,
  reconcileLockSql,
  sliceCatalogForSchema,
} from './catalog';
import { emitServerOperation, isConcurrentlyUnsupportedError } from './emit';

export const BACKFILL_BATCH_ROWS = 1000;

export type PostgresDriverOptions = {
  readonly skipAdvisoryLock?: boolean;
  readonly alreadyInTransaction?: boolean;
  readonly indexPhase?: 'inline' | 'skip' | 'only';
  readonly preloadedCatalog?: IntrospectedCatalog;
};

export type PostgresDriver = {
  reconcile(): Promise<void>;
};

type IndexOp = Extract<
  ServerOperation,
  { kind: 'create_index' | 'drop_invalid_index' }
>;

function isIndexOperation(op: ServerOperation): op is IndexOp {
  return op.kind === 'create_index' || op.kind === 'drop_invalid_index';
}

function planFor(
  declared: ReadonlyDeclaredSchema,
  catalog: IntrospectedCatalog,
  which: 'table' | 'index'
): SealedPlan {
  const plan = planServer(declared, catalog, { operations: which });
  if (!plan.ok) {
    const detail = plan.drift.map((d) => `${d.path}: ${d.message}`).join('\n');
    throw new Error(`db-schema postgres reconcile drift:\n${detail}`);
  }
  return plan.plan;
}

const MAX_BACKFILL_BATCHES = 1_000_000;

async function fetchBackfillBatch(
  client: SqlClient,
  op: Extract<ServerOperation, { kind: 'backfill' }>,
  cursor: string | null
): Promise<readonly { id: string }[]> {
  if (cursor === null) {
    return client.query<{ id: string }>(
      sql`SELECT id FROM ${ident(op.table)} WHERE ${ident(op.column)} IS NULL ORDER BY id LIMIT ${BACKFILL_BATCH_ROWS}`
    );
  }
  return client.query<{ id: string }>(
    sql`SELECT id FROM ${ident(op.table)} WHERE ${ident(op.column)} IS NULL AND id > ${cursor} ORDER BY id LIMIT ${BACKFILL_BATCH_ROWS}`
  );
}

async function runBatchedBackfill(
  client: SqlClient,
  op: Extract<ServerOperation, { kind: 'backfill' }>
): Promise<void> {
  const expression = raw(printBackfillExpression(op.expression, 'postgres'));
  let cursor: string | null = null;
  const completed = await retrySqlBounded(MAX_BACKFILL_BATCHES, async () => {
    const batch = await fetchBackfillBatch(client, op, cursor);
    if (batch.length === 0) return { done: true, value: true };
    const first = present(batch[0], 'batch[0]').id;
    const last = present(batch[batch.length - 1], 'batch[batch.length - 1]').id;
    await client.run(
      sql`UPDATE ${ident(op.table)} SET ${ident(op.column)} = ${expression} WHERE id >= ${first} AND id <= ${last} AND ${ident(op.column)} IS NULL`
    );
    cursor = last;
    return { done: false };
  });
  if (completed === undefined) {
    throw new Error(
      `db-schema backfill of ${op.table}.${op.column} exceeded ${MAX_BACKFILL_BATCHES} batches`
    );
  }
}

async function runIndexOp(
  client: SqlClient,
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

export async function executeTablePlan(
  tx: SqlClient,
  plan: SealedPlan
): Promise<void> {
  assertSealedPlan(plan, 'postgres');
  await mapSqlPerTable(plan.operations, async (op) => {
    if (isIndexOperation(op)) {
      throw new Error(`db-schema refused plan: ${op.kind} outside index phase`);
    }
    if (op.kind === 'backfill') {
      await runBatchedBackfill(tx, op);
      return;
    }
    await tx.run(emitServerOperation(op, { concurrently: false }));
  });
}

export async function executeIndexPlan(
  client: SqlClient,
  plan: SealedPlan,
  concurrently: boolean
): Promise<void> {
  assertSealedPlan(plan, 'postgres');
  for (const op of plan.operations) {
    if (!isIndexOperation(op)) {
      throw new Error(`db-schema refused plan: ${op.kind} in index phase`);
    }
    await runIndexOp(client, op, concurrently);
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
  const declared = schema._declared;
  let reusableCatalog: IntrospectedCatalog | undefined;

  const tablePhase = async (tx: SqlClient): Promise<void> => {
    if (!skipAdvisoryLock) await tx.run(reconcileLockSql());
    await tx.run(createSchemaSql(client.dbScope.schema));
    const catalog =
      options?.preloadedCatalog !== undefined
        ? sliceCatalogForSchema(options.preloadedCatalog, declared)
        : await readPostgresCatalog(
            { query: (q) => tx.query(q), dbScope: client.dbScope },
            declared
          );
    const plan = planFor(declared, catalog, 'table');
    await executeTablePlan(tx, plan);
    reusableCatalog = plan.operations.length === 0 ? catalog : undefined;
  };

  const indexesPhase = async (): Promise<void> => {
    const catalog =
      reusableCatalog ??
      (options?.preloadedCatalog !== undefined && indexPhase === 'only'
        ? sliceCatalogForSchema(options.preloadedCatalog, declared)
        : await readPostgresCatalog(client, declared));
    const plan = planFor(declared, catalog, 'index');
    await executeIndexPlan(client, plan, !alreadyInTransaction);
  };

  return {
    async reconcile(): Promise<void> {
      if (indexPhase !== 'only') {
        if (alreadyInTransaction) await tablePhase(client);
        else await client.transaction(tablePhase);
      }
      if (indexPhase !== 'skip') await indexesPhase();
    },
  };
}
