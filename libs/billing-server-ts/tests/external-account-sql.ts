import { Database } from 'bun:sqlite';
import type {
  RunResult,
  SqlClient,
} from '@pkgs/sql-client-root-shared-ts/interface';
import { SqlClientImplBunSqlite } from '@pkgs/sql-client-sqlite-root-server-ts/impl-bun-sqlite';
import type { Sql } from '@pkgs/sql-root-shared-ts/sql';

export type ExternalAccountSeed = {
  readonly userId: string;
  readonly provider: string;
  readonly externalId: string;
};

export type StatementRecord = {
  readonly sql: string;
  readonly values: readonly unknown[];
};

const EXTERNAL_ACCOUNTS_DDL = `
  CREATE TABLE auth_external_accounts (
    id TEXT PRIMARY KEY,
    created_at TEXT,
    updated_at TEXT,
    user_id TEXT NOT NULL,
    provider TEXT NOT NULL,
    external_id TEXT,
    metadata TEXT,
    deleted_at TEXT
  )
`;

const EXTERNAL_ACCOUNT_INSERT = 'INSERT INTO auth_external_accounts';

function seedTable(raw: Database, seeds: readonly ExternalAccountSeed[]): void {
  seeds.forEach((seed, index) => {
    raw.run(
      'INSERT INTO auth_external_accounts (id, user_id, provider, external_id) VALUES (?, ?, ?, ?)',
      [`seed-${index}`, seed.userId, seed.provider, seed.externalId]
    );
  });
}

/**
 * A SqlClient whose external-account reads come from a real in-memory table.
 * External-account inserts are applied to that table and also recorded through
 * `onRun`; every other write is only recorded, and reads of other tables are empty.
 */
export function externalAccountSql(
  seeds: readonly ExternalAccountSeed[],
  onRun: (statement: StatementRecord) => RunResult
): SqlClient {
  const raw = new Database(':memory:');
  raw.run(EXTERNAL_ACCOUNTS_DDL);
  seedTable(raw, seeds);
  const db = new SqlClientImplBunSqlite(raw);
  const client: SqlClient = {
    connect: () => db.connect(),
    disconnect: () => db.disconnect(),
    prepare: (query) => db.prepare(query),
    query: (query) =>
      query.sql.includes('FROM auth_external_accounts')
        ? db.query(query)
        : Promise.resolve([]),
    run: async (query: Sql<unknown>) => {
      const result = onRun(query);
      if (query.sql.includes(EXTERNAL_ACCOUNT_INSERT)) await db.run(query);
      return result;
    },
    transaction: (fn) => fn(client),
  };
  return client;
}
