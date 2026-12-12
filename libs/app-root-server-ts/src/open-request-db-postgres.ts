// @api-wall-ok

import type { RequestDb } from '@libs/app-root-shared-ts/open-request-db';
import { observeSync } from '@pkgs/observability-root-shared-ts/span';
import {
  adaptPgClientAsPool,
  openPgClientWithReadLanes,
} from '@pkgs/sql-client-postgres-server-ts/connect';
import type { PostgresDbScope } from '@pkgs/sql-client-root-shared-ts/postgres-db-scope';

export async function openRequestDb(
  connectionString: string,
  dbScope: PostgresDbScope,
  options: { readonly connections?: number } = {}
): Promise<RequestDb> {
  const { client, sqlClient } = await openPgClientWithReadLanes({
    connectionString,
    dbScope,
    skipDefaultPublicPin: true,
    clientOptions: {
      connectionTimeoutMillis: 2_000,
      query_timeout: 10_000,
      pipeline: true,
    },
    observeOpen: (stage, run) => observeSync(stage, run),
    connections: options.connections ?? 1,
    observePrimaryOpen: (open) => observeSync('database', open),
  });
  const pool = adaptPgClientAsPool(client, dbScope, connectionString, {
    skipDefaultPublicPin: true,
  });
  return { kind: 'postgres', sqlClient, pool };
}
