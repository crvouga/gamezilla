// @api-wall-ok

import type { RequestDb } from '@libs/app-root-shared-ts/open-request-db';
import { observeSync } from '@pkgs/observability-root-shared-ts/span';
import {
  adaptPgClientAsPool,
  openPgClient,
} from '@pkgs/sql-client-postgres-server-ts/connect';
import type { PostgresDbScope } from '@pkgs/sql-client-root-shared-ts/postgres-db-scope';

export async function openRequestDb(
  connectionString: string,
  dbScope: PostgresDbScope
): Promise<RequestDb> {
  const { client, sqlClient } = await observeSync('database', () =>
    openPgClient({
      connectionString,
      dbScope,
      skipDefaultPublicPin: true,
      clientOptions: {
        connectionTimeoutMillis: 2_000,
        query_timeout: 10_000,
        pipeline: true,
      },
      observeOpen: (stage, run) => observeSync(stage, run),
    })
  );
  const pool = adaptPgClientAsPool(client, dbScope, connectionString, {
    skipDefaultPublicPin: true,
  });
  return { kind: 'postgres', sqlClient, pool };
}
