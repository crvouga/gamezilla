import type { ServerOperation } from './operations';

export type Engine = 'postgres' | 'sqlite';

export type OperationKind = ServerOperation['kind'];

export type DialectCaps = {
  readonly engine: Engine;
  readonly transactionalDdl: boolean;
  readonly concurrentIndexes: boolean;
  readonly undeclaredColumns: 'reject' | 'preserve';
  readonly permittedOperations: readonly OperationKind[];
};

export const POSTGRES_CAPS: DialectCaps = {
  engine: 'postgres',
  transactionalDdl: true,
  concurrentIndexes: true,
  undeclaredColumns: 'reject',
  permittedOperations: [
    'create_table',
    'create_unique_index',
    'add_column',
    'backfill',
    'create_index',
    'drop_invalid_index',
    'drop_not_null',
    'widen_integer',
    'drop_default',
  ],
};

export const SQLITE_CAPS: DialectCaps = {
  engine: 'sqlite',
  transactionalDdl: true,
  concurrentIndexes: false,
  undeclaredColumns: 'preserve',
  permittedOperations: [
    'create_table',
    'create_unique_index',
    'add_column',
    'backfill',
    'create_index',
  ],
};

export const ENGINE_CAPS: Readonly<Record<Engine, DialectCaps>> = {
  postgres: POSTGRES_CAPS,
  sqlite: SQLITE_CAPS,
};
