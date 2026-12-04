import { installPostgresSqliteCompat } from '@pkgs/postgres-sqlite-compat-shared-ts/install';
import { SqlClientImplMockingbirdPostgres } from '@pkgs/sql-client-postgres-server-ts/impl-mockingbird-postgres';
import { createPostgresDbScope } from '@pkgs/sql-client-root-shared-ts/postgres-db-scope';
import { SqlClientImplBunSqlite } from '@pkgs/sql-client-sqlite-root-server-ts/impl-bun-sqlite';
import { SqlClientImplMockingbirdSqlite } from '@pkgs/sql-client-sqlite-root-shared-ts/impl-mockingbird-sqlite';
import { dropTables } from './drop-tables';
import { harnessLogger } from './harness-helpers';
import type { BackendFactory, MatrixBackend } from './types';

const FIXED_NOW = () => new Date('2020-01-01T00:00:00.000Z');

type EphemeralArgs = {
  readonly kind: MatrixBackend['kind'];
  readonly name: string;
  readonly dialect: MatrixBackend['dialect'];
  readonly client: MatrixBackend['client'];
  readonly disconnect: () => Promise<void>;
};

function ephemeral(args: EphemeralArgs): MatrixBackend {
  const { kind, name, dialect, client, disconnect } = args;
  return {
    kind,
    name,
    dialect,
    client,
    cleanup: async (tables) => {
      await dropTables(client, tables, dialect);
    },
    close: disconnect,
  };
}

export const MOCKINGBIRD_SQLITE_FACTORY: BackendFactory = {
  kind: 'mockingbird-sqlite',
  name: 'mockingbird-sqlite',
  dialect: 'sqlite',
  always: true,
  open: async () => {
    const client = SqlClientImplMockingbirdSqlite.open({
      seed: 1,
      now: FIXED_NOW,
    });
    await client.connect();
    return ephemeral({
      kind: 'mockingbird-sqlite',
      name: 'mockingbird-sqlite',
      dialect: 'sqlite',
      client,
      disconnect: () => client.disconnect(),
    });
  },
};

export const BUN_SQLITE_FACTORY: BackendFactory = {
  kind: 'bun-sqlite',
  name: 'bun-sqlite',
  dialect: 'sqlite',
  always: true,
  open: async () => {
    const client = SqlClientImplBunSqlite.open(':memory:');
    await client.connect();
    return ephemeral({
      kind: 'bun-sqlite',
      name: 'bun-sqlite',
      dialect: 'sqlite',
      client,
      disconnect: () => client.disconnect(),
    });
  },
};

export const MOCKINGBIRD_POSTGRES_FACTORY: BackendFactory = {
  kind: 'mockingbird-postgres',
  name: 'mockingbird-postgres',
  dialect: 'postgres',
  always: true,
  open: async () => {
    const client = SqlClientImplMockingbirdPostgres.open({
      seed: 1,
      now: FIXED_NOW,
      dbScope: createPostgresDbScope('public'),
    });
    await client.connect();
    return ephemeral({
      kind: 'mockingbird-postgres',
      name: 'mockingbird-postgres',
      dialect: 'postgres',
      client,
      disconnect: () => client.disconnect(),
    });
  },
};

async function trySqliteWasm(): Promise<BackendFactory | null> {
  try {
    const { SqlClientImplSqliteWasm } = await import(
      '@pkgs/sql-client-sqlite-root-client-ts/impl-sqlite-wasm'
    );
    return {
      kind: 'sqlite-wasm',
      name: 'sqlite-wasm',
      dialect: 'sqlite',
      always: false,
      open: async () => {
        const client = await SqlClientImplSqliteWasm.open();
        await client.connect();
        return ephemeral({
          kind: 'sqlite-wasm',
          name: 'sqlite-wasm',
          dialect: 'sqlite',
          client,
          disconnect: () => client.disconnect(),
        });
      },
    };
  } catch {
    return null;
  }
}

export const ALWAYS_FACTORIES: readonly BackendFactory[] = [
  MOCKINGBIRD_SQLITE_FACTORY,
  BUN_SQLITE_FACTORY,
  MOCKINGBIRD_POSTGRES_FACTORY,
];

async function probeSqliteWasm(): Promise<BackendFactory | null> {
  const wasm = await trySqliteWasm();
  if (wasm === null) return null;
  try {
    const probe = await wasm.open();
    await probe.close();
    return wasm;
  } catch (error: unknown) {
    harnessLogger.info('sqlite-wasm backend is unavailable', {
      error: String(error),
    });
    return null;
  }
}

export async function loadAvailableFactories(): Promise<
  readonly BackendFactory[]
> {
  const wasm = await probeSqliteWasm();
  return wasm === null ? [...ALWAYS_FACTORIES] : [...ALWAYS_FACTORIES, wasm];
}

export async function openBackend(
  factory: BackendFactory
): Promise<MatrixBackend> {
  const backend = await factory.open();
  if (
    factory.dialect === 'postgres' &&
    factory.kind === 'mockingbird-postgres'
  ) {
    return backend;
  }
  if (factory.dialect === 'postgres') {
    await installPostgresSqliteCompat({ sqlClient: backend.client });
  }
  return backend;
}

export function factoriesForDialect(
  factories: readonly BackendFactory[],
  dialect: 'sqlite' | 'postgres'
): BackendFactory[] {
  return factories.filter((f) => f.dialect === dialect);
}
