import type { Clock } from '@pkgs/clock-shared-ts/types';
import type { HarnessCheckpointSqlFormat } from '@pkgs/harness-console-shared-ts/checkpoint';
import {
  adaptMockingbirdPostgresAsPool,
  SqlClientImplMockingbirdPostgres,
} from '@pkgs/sql-client-postgres-server-ts/impl-mockingbird-postgres';
import type { Pool } from '@pkgs/sql-client-postgres-shared-ts/pg-types';
import { openHarnessMockingbirdPostgresFromSeed } from '@pkgs/sql-client-root-harness-ts/open-harness-mockingbird-postgres-from-seed';
import { createPostgresDbScope } from '@pkgs/sql-client-root-shared-ts/postgres-db-scope';
import { SqlClientImplMockingbirdSqlite } from '@pkgs/sql-client-sqlite-root-shared-ts/impl-mockingbird-sqlite';
import type { HarnessSql } from './sql-types';
import { nextHarnessSqlDatabaseName } from './sql-types';

function normalizeSqliteSeed(seed: number | bigint | undefined): number {
  if (seed === undefined) return 1;
  const raw =
    typeof seed === 'bigint' ? Number(seed & 0x7fffffffn) : Math.trunc(seed);
  return Number.isSafeInteger(raw) && raw !== 0 ? Math.abs(raw) : 1;
}

function openMockingbirdSqlite(
  clock: Clock,
  seed?: number | bigint
): SqlClientImplMockingbirdSqlite {
  return SqlClientImplMockingbirdSqlite.open({
    seed: normalizeSqliteSeed(seed),
    now: () => new Date(clock.now()),
  });
}

function openMockingbirdPostgres(
  clock: Clock,
  seed?: number | bigint
): {
  client: SqlClientImplMockingbirdPostgres;
  pool: Pool;
} {
  const client = SqlClientImplMockingbirdPostgres.open({
    seed: seed ?? 1,
    now: () => new Date(clock.now()),
    dbScope: createPostgresDbScope('public'),
  });
  return { client, pool: adaptMockingbirdPostgresAsPool(() => client.rawDb) };
}

export function openMemClientSql(
  logicalName: string,
  clock: Clock,
  seed?: number | bigint
): HarnessSql {
  let databaseName = nextHarnessSqlDatabaseName(logicalName);
  let live = openMockingbirdSqlite(clock, seed);
  return {
    get sqlClient() {
      return live;
    },
    get databaseName() {
      return databaseName;
    },
    disconnect: () => live.disconnect(),
    reset: async () => {
      const prev = live;
      databaseName = nextHarnessSqlDatabaseName(logicalName);
      live = openMockingbirdSqlite(clock, seed);
      await live.connect();
      await prev.disconnect();
    },
    exportBytes: () => Promise.resolve(live.exportDatabaseBytes()),
    importBytes: (bytes) => {
      live.importDatabaseBytes(bytes);
      return Promise.resolve();
    },
  };
}

export function openMemServerSql(
  logicalName: string,
  clock: Clock,
  seed?: number | bigint
): HarnessSql {
  let databaseName = nextHarnessSqlDatabaseName(logicalName);
  let live = openMockingbirdPostgres(clock, seed);
  return {
    get sqlClient() {
      return live.client;
    },
    get databaseName() {
      return databaseName;
    },
    get pool() {
      return live.pool;
    },
    disconnect: () => live.client.disconnect(),
    reset: async () => {
      const prev = live;
      databaseName = nextHarnessSqlDatabaseName(logicalName);
      live = openMockingbirdPostgres(clock, seed);
      await live.client.connect();
      await prev.client.disconnect();
    },
    exportBytes: () => Promise.resolve(live.client.exportDatabaseBytes()),
    importBytes: (bytes) => {
      live.client.importDatabaseBytes(bytes);
      return Promise.resolve();
    },
  };
}

export async function openMemServerSqlFromSeed(
  logicalName: string,
  clock: Clock,
  seedBytes: Uint8Array
): Promise<HarnessSql> {
  let databaseName = nextHarnessSqlDatabaseName(logicalName);
  let live = openHarnessMockingbirdPostgresFromSeed({ seedBytes, clock });
  await live.sqlClient.connect();
  return {
    get sqlClient() {
      return live.sqlClient;
    },
    get databaseName() {
      return databaseName;
    },
    get pool() {
      return live.pool;
    },
    disconnect: () => live.disconnect(),
    reset: async () => {
      const prev = live;
      databaseName = nextHarnessSqlDatabaseName(logicalName);
      live = openHarnessMockingbirdPostgresFromSeed({ seedBytes, clock });
      await live.sqlClient.connect();
      await prev.disconnect();
    },
    exportBytes: () => Promise.resolve(live.exportBytes()),
    importBytes: (bytes) => {
      live.importBytes(bytes);
      return Promise.resolve();
    },
  };
}

export const MEM_CHECKPOINT_SQL_FORMAT: HarnessCheckpointSqlFormat =
  'mixed-pgmm-sqlm';
