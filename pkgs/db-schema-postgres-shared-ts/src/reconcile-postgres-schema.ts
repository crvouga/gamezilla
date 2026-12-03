import type { Schema } from '@pkgs/db-schema-root-shared-ts/types';
import type {
  PostgresSqlClient,
  SqlClient,
} from '@pkgs/sql-client-root-shared-ts/interface';
import type { PostgresDbScope } from '@pkgs/sql-client-root-shared-ts/postgres-db-scope';
import type { PostgresDriverOptions } from './driver';
import { postgres } from './driver';

export type ReconcilePostgresSchemaOptions = PostgresDriverOptions;

export async function reconcilePostgresSchema(
  client: SqlClient,
  schema: Schema,
  dbScope: PostgresDbScope,
  options?: ReconcilePostgresSchemaOptions
): Promise<void> {
  const postgresClient: PostgresSqlClient = {
    dbScope,
    connect: () => client.connect(),
    disconnect: () => client.disconnect(),
    query: (q) => client.query(q),
    run: (q) => client.run(q),
    prepare: (q) => client.prepare(q),
    transaction: (fn) => client.transaction(fn),
  };
  await postgres(schema, postgresClient, {
    ...options,
    indexPhase: options?.indexPhase ?? 'inline',
  }).reconcile();
}
