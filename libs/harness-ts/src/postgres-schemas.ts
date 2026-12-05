import { multiplayerGames } from '@libs/game-matchmaking-shared-ts/multiplayer-tables';
import type { ComposedSubs } from '@libs/sub-shared-ts/compose';
import { idpSchema } from '@pkgs/auth-inhouse-shared-ts/tables';
import { registerTables } from '@pkgs/db-schema-root-shared-ts/register-tables';
import type { Schema } from '@pkgs/db-schema-root-shared-ts/types';
import { entityStoreSchema } from '@pkgs/entity-store-shared-ts/tables';
import { reconcileKvPostgres } from '@pkgs/kv-postgres-shared-ts/reconcile-postgres';
import { kvSchema } from '@pkgs/kv-root-shared-ts/tables';
import { createLogger } from '@pkgs/logger-shared-ts/logger';
import { matchmakingSchema } from '@pkgs/matchmaking-sql-shared-ts/tables';
import { outboxSchema } from '@pkgs/outbox-shared-ts/tables';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import type { PostgresDbScope } from '@pkgs/sql-client-root-shared-ts/postgres-db-scope';
import { syncEngineServerSchema } from '@pkgs/sync-engine-shared-ts/tables';

type SchemaContext = {
  readonly sqlClient: SqlClient;
  readonly dbScope: PostgresDbScope;
  readonly now: () => number;
};

type HarnessSchema = {
  readonly schema: Schema;
  readonly reconcile?: (ctx: SchemaContext) => Promise<void>;
};

const friendsMatchHistorySchema = registerTables([multiplayerGames]);

export function harnessPostgresSchemas(
  app: Pick<ComposedSubs, 'schema' | 'subNames' | 'tableNames'>
): readonly HarnessSchema[] {
  const needsMatchHistory =
    app.subNames.includes('friends') &&
    !app.tableNames.includes(multiplayerGames.name);
  return [
    { schema: syncEngineServerSchema },
    { schema: outboxSchema },
    { schema: matchmakingSchema },
    { schema: app.schema },
    ...(needsMatchHistory ? [{ schema: friendsMatchHistorySchema }] : []),
    {
      schema: kvSchema,
      reconcile: ({ sqlClient, dbScope, now }) =>
        reconcileKvPostgres(
          sqlClient,
          createLogger({
            name: 'harness:reconcile-postgres',
            level: 'silent',
            now,
          }),
          { dbScope, skipAdvisoryLock: true, alreadyInTransaction: false }
        ),
    },
    { schema: entityStoreSchema },
    { schema: idpSchema },
  ];
}
