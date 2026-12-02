import { findNondeterministicSql } from '@pkgs/sql-client-root-shared-ts/agnostic-sql';
import type { Sql } from '@pkgs/sql-root-shared-ts/sql';
import sql from '@pkgs/sql-root-shared-ts/sql';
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

function withReturning(query: Sql<unknown>): Sql<QueryRow> {
  if (hasReturningClause(query)) {
    return query as Sql<QueryRow>;
  }
  return sql<QueryRow>`${query} RETURNING *`;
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

export type WrapMutationDbOptions = {
  readonly hardDeletable?: ReadonlySet<string>;
};

function rejectDomainHardDelete(
  table: string,
  hardDeletable: ReadonlySet<string>
): void {
  if (FRAMEWORK_TABLE_SET.has(table) || hardDeletable.has(table)) return;
  throw new MutationError(
    'NO_HARD_DELETE',
    `Hard DELETE FROM ${table} is forbidden; set deleted_at instead.`,
    { table }
  );
}

export function wrapMutationDb(
  tx: MutationDb,
  env: MutationEnv,
  options: WrapMutationDbOptions = {}
): WrappedMutationDb {
  const capture: WriteCaptureBag = createWriteCaptureBag();
  const hardDeletable = options.hardDeletable ?? new Set<string>();

  async function execWrite(
    query: Sql<unknown>,
    table: string,
    op: 'insert' | 'upsert' | 'update'
  ): Promise<QueryRow[]> {
    capture.touch(table);
    const injected = NON_DOMAIN_WRITE_TABLES.has(table)
      ? query
      : injectManagedColumns(query, env, op);
    const returning = withReturning(injected);
    const rows = await tx.query(returning);
    if (rows.length > 0) {
      capture.addImages(table, rows as QueryRow[]);
    }
    return rows as QueryRow[];
  }

  const wrapped: MutationDb = {
    query: async (query) => {
      rejectNondeterministicSql(query);
      const classified = classify(query);
      if (classified.kind === 'delete' || classified.kind === 'write')
        rejectReadOnlyTableWrite(classified.table);
      if (classified.kind === 'delete') {
        rejectDomainHardDelete(classified.table, hardDeletable);
        return tx.query(query);
      }
      if (classified.kind === 'write') {
        return (await execWrite(
          query,
          classified.table,
          classified.op
        )) as never;
      }
      return tx.query(query);
    },
    run: async (query) => {
      rejectNondeterministicSql(query);
      const classified = classify(query);
      if (classified.kind === 'delete' || classified.kind === 'write')
        rejectReadOnlyTableWrite(classified.table);
      if (classified.kind === 'delete') {
        rejectDomainHardDelete(classified.table, hardDeletable);
        return tx.run(query);
      }
      if (classified.kind === 'write') {
        const rows = await execWrite(query, classified.table, classified.op);
        return { changes: rows.length, lastInsertRowid: 0 };
      }
      if (
        classified.kind === 'other' &&
        classified.reason.startsWith('parse_error')
      ) {
        const head = query.sql.trimStart().slice(0, 6).toUpperCase();
        if (head.startsWith('INSERT') || head.startsWith('UPDATE')) {
          throw new MutationError(
            'UNCLASSIFIABLE_SQL',
            `Mutation SQL could not be classified: ${classified.reason}`,
            { reason: classified.reason }
          );
        }
      }
      return tx.run(query);
    },
  };

  return {
    tx: wrapped,
    getCapture: () => capture.snapshot(),
  };
}
