import { findNondeterministicSql } from '@pkgs/sql-client-root-shared-ts/agnostic-sql';
import type { Sql } from '@pkgs/sql-root-shared-ts/sql';
import sql from '@pkgs/sql-root-shared-ts/sql';
import type { ClassifiedStatement } from './classify';
import { classify, hasReturningClause } from './classify';
import {
  FRAMEWORK_READ_ONLY_TABLE_NAMES,
  FRAMEWORK_TABLE_NAMES,
} from './framework-server-ddl';
import { injectManagedColumns } from './inject-managed-columns';
import type { MutationDb, MutationEnv } from './mutations-types';
import { MutationError } from './mutations-types';
import type { QueryRow } from './v2';
import type { WriteCaptureBag, WriteCaptureSnapshot } from './write-capture';
import { createWriteCaptureBag } from './write-capture';

const FRAMEWORK_TABLE_SET: ReadonlySet<string> = new Set(FRAMEWORK_TABLE_NAMES);

const READ_ONLY_TABLE_SET: ReadonlySet<string> = new Set(
  FRAMEWORK_READ_ONLY_TABLE_NAMES
);

const NON_DOMAIN_WRITE_TABLES: ReadonlySet<string> = new Set([
  ...FRAMEWORK_TABLE_NAMES,
  'outbox_events',
  'outbox_deliveries',
]);

export type WrappedMutationDb = {
  readonly tx: MutationDb;
  readonly getCapture: () => WriteCaptureSnapshot;
};

function withReturning<T extends Record<string, unknown>>(
  query: Sql<T>
): Sql<T> {
  if (hasReturningClause(query)) return query;
  return sql<T>`${query} RETURNING *`;
}

function rejectReadOnlyTableWrite(table: string): void {
  if (!READ_ONLY_TABLE_SET.has(table)) return;
  throw new MutationError(
    'READ_ONLY_TABLE',
    `${table} holds authoritative query results; a mutation cannot write it.`,
    { table }
  );
}

function rejectNondeterministicSql(query: Sql<unknown>): void {
  const kind = findNondeterministicSql(query.sql);
  if (kind === null) return;
  throw new MutationError(
    'NONDETERMINISTIC_SQL',
    `Mutation SQL may not mint time, ids or randomness (${kind}); pass the value in as a bound parameter from env.now() or createId.`,
    { kind }
  );
}

function rejectHardDelete(classified: ClassifiedStatement): void {
  if (classified.kind !== 'delete') return;
  if (FRAMEWORK_TABLE_SET.has(classified.table)) return;
  throw new MutationError(
    'NO_HARD_DELETE',
    `Hard DELETE FROM ${classified.table} is forbidden; set deleted_at instead.`,
    { table: classified.table }
  );
}

function classifyGuardedStatement(query: Sql<unknown>): ClassifiedStatement {
  rejectNondeterministicSql(query);
  const classified = classify(query);
  if (classified.kind === 'delete' || classified.kind === 'write') {
    rejectReadOnlyTableWrite(classified.table);
  }
  rejectHardDelete(classified);
  return classified;
}

function rejectUnclassifiableWrite(
  classified: ClassifiedStatement,
  query: Sql<unknown>
): void {
  if (classified.kind !== 'other') return;
  if (!classified.reason.startsWith('parse_error')) return;
  const head = query.sql.trimStart().slice(0, 6).toUpperCase();
  if (!head.startsWith('INSERT') && !head.startsWith('UPDATE')) return;
  throw new MutationError(
    'UNCLASSIFIABLE_SQL',
    `Mutation SQL could not be classified: ${classified.reason}`,
    { reason: classified.reason }
  );
}

export function wrapMutationDb(
  tx: MutationDb,
  env: MutationEnv
): WrappedMutationDb {
  const capture: WriteCaptureBag = createWriteCaptureBag();

  async function execWrite<T extends Record<string, unknown>>(
    query: Sql<T>,
    table: string,
    op: 'insert' | 'upsert' | 'update'
  ): Promise<T[]> {
    capture.touch(table);
    const injected = NON_DOMAIN_WRITE_TABLES.has(table)
      ? query
      : injectManagedColumns(query, env, op);
    const rows = await tx.query(withReturning(injected));
    if (rows.length > 0) {
      capture.addImages(table, rows);
    }
    return rows;
  }

  const wrapped: MutationDb = {
    query: async (query) => {
      const classified = classifyGuardedStatement(query);
      if (classified.kind === 'write') {
        return execWrite(query, classified.table, classified.op);
      }
      return tx.query(query);
    },
    run: async (query) => {
      const classified = classifyGuardedStatement(query);
      if (classified.kind === 'write') {
        const rows = await execWrite(
          sql<QueryRow>`${query}`,
          classified.table,
          classified.op
        );
        return { changes: rows.length, lastInsertRowid: 0 };
      }
      rejectUnclassifiableWrite(classified, query);
      return tx.run(query);
    },
  };

  return {
    tx: wrapped,
    getCapture: () => capture.snapshot(),
  };
}
