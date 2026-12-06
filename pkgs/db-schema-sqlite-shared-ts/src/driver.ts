import type { SealedPlan } from '@pkgs/db-schema-root-shared-ts/operations';
import { planClient } from '@pkgs/db-schema-root-shared-ts/plan-client';
import { assertSealedPlan } from '@pkgs/db-schema-root-shared-ts/sealed-plan';
import type { Schema } from '@pkgs/db-schema-root-shared-ts/types';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import { runSqlStatements } from '@pkgs/sql-client-root-shared-ts/statements';
import { readSqliteCatalog } from './catalog';
import { emitClientOperation } from './emit';

export type SqliteDriver = {
  reconcile(): Promise<void>;
};

export async function executeSqlitePlan(
  tx: SqlClient,
  plan: SealedPlan
): Promise<void> {
  assertSealedPlan(plan, 'sqlite');
  const statements = plan.operations.map((op) => {
    if (!isClientOperation(op)) {
      throw new Error(
        `db-schema refused plan: sqlite does not permit ${op.kind}`
      );
    }
    return emitClientOperation(op);
  });
  await runSqlStatements(tx, statements);
}

function isClientOperation(
  op: SealedPlan['operations'][number]
): op is Parameters<typeof emitClientOperation>[0] {
  return (
    op.kind === 'create_table' ||
    op.kind === 'create_unique_index' ||
    op.kind === 'add_column' ||
    op.kind === 'backfill' ||
    op.kind === 'create_index'
  );
}

export function sqlite(schema: Schema, client: SqlClient): SqliteDriver {
  return {
    async reconcile(): Promise<void> {
      const declared = schema._declared;
      await client.transaction(async (tx) => {
        const catalog = await readSqliteCatalog(
          tx,
          new Set(Object.keys(declared.tables))
        );
        const plan = planClient(declared, catalog);
        if (!plan.ok) {
          const detail = plan.drift
            .map((d) => `${d.path}: ${d.message}`)
            .join('\n');
          throw new Error(`db-schema sqlite reconcile drift:\n${detail}`);
        }
        await executeSqlitePlan(tx, plan.plan);
      });
    },
  };
}
