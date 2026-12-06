import type {
  PreparedStatement,
  RunResult,
  SqlClient,
} from '@pkgs/sql-client-root-shared-ts/interface';
import type { Oo1SqlClient } from '@pkgs/sql-client-sqlite-web-shared-ts/oo1-sql-client';
import type { SqliteWorkerDatabase } from '@pkgs/sql-client-sqlite-web-shared-ts/sqlite-worker-host';
import type { Sql } from '@pkgs/sql-root-shared-ts/sql';

const OPEN_TX = new Set(['BEGIN', 'SAVEPOINT']);
const CLOSE_TX = new Set(['COMMIT', 'END', 'RELEASE']);
const READ_SQL = new Set(['SELECT', 'EXPLAIN']);

export type SnapshotStep = {
  readonly depth: number;
  readonly store: boolean;
};

function firstWord(sql: string): string {
  const match = /^\s*([A-Za-z]+)/.exec(sql);
  const word = match?.[1];
  return word === undefined ? '' : word.toUpperCase();
}

function fullRollback(sql: string, word: string): boolean {
  return word === 'ROLLBACK' && !sql.toUpperCase().includes(' TO ');
}

function followingDepth(sql: string, word: string, depth: number): number {
  if (OPEN_TX.has(word)) return depth + 1;
  if (CLOSE_TX.has(word)) return depth > 0 ? depth - 1 : 0;
  if (fullRollback(sql, word)) return 0;
  return depth;
}

function storesSnapshot(
  sql: string,
  word: string,
  before: number,
  after: number
): boolean {
  if (CLOSE_TX.has(word)) return before > 0 && after === 0;
  if (OPEN_TX.has(word) || word === 'ROLLBACK' || READ_SQL.has(word)) {
    return false;
  }
  if (word === 'PRAGMA') return before === 0 && sql.includes('=');
  return before === 0 && word.length > 0;
}

export function snapshotStep(sql: string, depth: number): SnapshotStep {
  const word = firstWord(sql);
  const next = followingDepth(sql, word, depth);
  return { depth: next, store: storesSnapshot(sql, word, depth, next) };
}

export class SnapshotDatabase implements SqliteWorkerDatabase {
  private depth = 0;

  constructor(
    private readonly db: Oo1SqlClient,
    private readonly persist: () => Promise<void>
  ) {}

  connect(): Promise<void> {
    return this.db.connect();
  }

  disconnect(): Promise<void> {
    return this.db.disconnect();
  }

  query<T extends Record<string, unknown>>(query: Sql<T>): Promise<T[]> {
    return this.db.query(query);
  }

  async run(query: Sql<unknown>): Promise<RunResult> {
    const before = this.depth;
    const result = await this.db.run(query);
    const step = snapshotStep(query.sql, before);
    this.depth = step.depth;
    if (step.store) await this.persist();
    return result;
  }

  async transaction<T>(fn: (tx: SqlClient) => Promise<T>): Promise<T> {
    const result = await this.db.transaction(fn);
    await this.persist();
    return result;
  }

  prepare<T extends Record<string, unknown>>(
    query: Sql<T>
  ): PreparedStatement<T> {
    return this.db.prepare(query);
  }

  exportDatabaseBytes(): Uint8Array {
    return this.db.exportDatabaseBytes();
  }

  async importDatabaseBytes(bytes: Uint8Array): Promise<void> {
    await this.db.importDatabaseBytes(bytes);
    this.depth = 0;
    await this.persist();
  }
}
