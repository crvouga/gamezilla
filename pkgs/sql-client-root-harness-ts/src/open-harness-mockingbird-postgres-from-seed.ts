import type { Clock } from '@pkgs/clock-shared-ts/types';
import {
  adaptMockingbirdPostgresAsPool,
  SqlClientImplMockingbirdPostgres,
} from '@pkgs/sql-client-postgres-server-ts/impl-mockingbird-postgres';
import type { Pool } from '@pkgs/sql-client-postgres-shared-ts/pg-types';
import { createPostgresDbScope } from '@pkgs/sql-client-root-shared-ts/postgres-db-scope';

export type OpenHarnessMockingbirdPostgresFromSeedArgs = {
  readonly seedBytes: Uint8Array;
  readonly clock: Clock;
  readonly logicalName?: string;
};

export type HarnessMockingbirdPostgresSqlBundle = {
  readonly sqlClient: SqlClientImplMockingbirdPostgres;
  readonly pool: Pool;
  disconnect(): Promise<void>;
  exportBytes(): Uint8Array;
  importBytes(bytes: Uint8Array): void;
};

export function openHarnessMockingbirdPostgresFromSeed(
  args: OpenHarnessMockingbirdPostgresFromSeedArgs
): HarnessMockingbirdPostgresSqlBundle {
  const client = SqlClientImplMockingbirdPostgres.open({
    seed: 1,
    now: () => new Date(args.clock.now()),
    dbScope: createPostgresDbScope('public'),
    installSqliteCompat: false,
  });
  client.importDatabaseBytes(args.seedBytes);
  const pool = adaptMockingbirdPostgresAsPool(() => client.rawDb);
  return {
    sqlClient: client,
    pool,
    disconnect: () => client.disconnect(),
    exportBytes: () => client.exportDatabaseBytes(),
    importBytes: (bytes) => {
      client.importDatabaseBytes(bytes);
    },
  };
}
