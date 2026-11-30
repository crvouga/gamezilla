import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';

import { reconcileSyncEnginePostgres } from './reconcile-sync-engine-postgres';

export async function applyFrameworkServerDdl(args: {
  sqlClient: SqlClient;
}): Promise<void> {
  await reconcileSyncEnginePostgres(args.sqlClient);
}
