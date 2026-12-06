import { clientConfig } from '@libs/app-config-shared-ts/tables';
import {
  spaces,
  spacesOpenSessions,
  spacesUsers,
} from '@libs/spaces-shared-ts/tables';
import { registerTables } from '@pkgs/db-schema-root-shared-ts/register-tables';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import { migrateLocalSchema } from '@pkgs/sync-engine-client-ts/local-schema-migrate';

const domainSchema = registerTables([
  spaces,
  spacesUsers,
  spacesOpenSessions,
  clientConfig,
]);

const localSchema = {
  domainSchema,
  cacheTableNames: [
    spaces.name,
    spacesUsers.name,
    spacesOpenSessions.name,
    clientConfig.name,
  ],
};

export async function migrateIosLocalSchema(client: SqlClient): Promise<void> {
  await migrateLocalSchema(client, localSchema);
}
