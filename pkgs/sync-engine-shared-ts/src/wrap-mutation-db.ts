import { findNondeterministicSql } from '@pkgs/sql-client-root-shared-ts/agnostic-sql';
import type { RunResult } from '@pkgs/sql-client-root-shared-ts/interface';
import {
  bumpRequestReadVersion,
  propagateRequestMeta,
} from '@pkgs/sql-client-root-shared-ts/statement-cache';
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

export type WrapMutationDbOptions = {
  readonly hardDeletable?: ReadonlySet<string>;
};

type WrapDeps = {
  readonly tx: MutationDb;
  readonly env: MutationEnv;
  readonly capture: WriteCaptureBag;
  readonly hardDeletable: ReadonlySet<string>;
};

type WriteOp = 'insert' | 'upsert' | 'update';

function withReturning<T>(query: Sql<T>): Sql<T> {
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

function rejectHardDelete(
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

function assertMutationAllowed(
  query: Sql<unknown>,
  hardDeletable: ReadonlySet<string>
): ClassifiedStatement {
  rejectNondeterministicSql(query);
  const classified = classify(query);
  if (classified.kind === 'delete' || classified.kind === 'write') {
    rejectReadOnlyTableWrite(classified.table);
  }
  if (classified.kind === 'delete') {
    rejectHardDelete(classified.table, hardDeletable);
  }
  return classified;
}

function returnsFullRowImage(query: Sql<unknown>): boolean {
  return (
    !hasReturningClause(query) || /\bRETURNING\s+\*\s*;?\s*$/i.test(query.sql)
  );
}

async function executeManagedWrite<T extends Record<string, unknown>>(
  deps: WrapDeps,
  query: Sql<T>,
  table: string,
  op: WriteOp
): Promise<T[]> {
  if (table === 'client_config' || table === 'billing_subscriptions') {
    bumpRequestReadVersion(deps.tx, 'access');
  }
  const injected = NON_DOMAIN_WRITE_TABLES.has(table)
    ? query
    : injectManagedColumns(query, deps.env, op);
  const fullImages = returnsFullRowImage(injected);
  const rows = await deps.tx.query(withReturning(injected));
  if (rows.length > 0) {
    if (fullImages) deps.capture.addImages(table, rows);
    else deps.capture.addIds(table, rows);
  }
  return rows;
}

async function queryMutation<T extends Record<string, unknown>>(
  deps: WrapDeps,
  query: Sql<T>
): Promise<T[]> {
  const classified = assertMutationAllowed(query, deps.hardDeletable);
  if (classified.kind === 'write') {
    return executeManagedWrite(deps, query, classified.table, classified.op);
  }
  return deps.tx.query(query);
}

async function runMutation(
  deps: WrapDeps,
  query: Sql<unknown>
): Promise<RunResult> {
  const classified = assertMutationAllowed(query, deps.hardDeletable);
  if (classified.kind === 'write') {
    const rows = await executeManagedWrite(
      deps,
      sql<QueryRow>`${query}`,
      classified.table,
      classified.op
    );
    return { changes: rows.length, lastInsertRowid: 0 };
  }
  rejectUnclassifiableWrite(classified, query);
  return deps.tx.run(query);
}

export function wrapMutationDb(
  tx: MutationDb,
  env: MutationEnv,
  options: WrapMutationDbOptions = {}
): WrappedMutationDb {
  const capture: WriteCaptureBag = createWriteCaptureBag();
  const hardDeletable = options.hardDeletable ?? new Set<string>();
  const deps: WrapDeps = { tx, env, capture, hardDeletable };
  const wrapped: MutationDb = propagateRequestMeta(tx, {
    query: (query) => queryMutation(deps, query),
    run: (query) => runMutation(deps, query),
  });
  return {
    tx: wrapped,
    getCapture: () => capture.snapshot(),
  };
}
