import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import { raw } from '@pkgs/sql-root-shared-ts/sql';

export async function applySqliteConnectionPragmas(
  client: Pick<SqlClient, 'run'>
): Promise<void> {
  await client.run(raw('PRAGMA foreign_keys = ON'));
  await client.run(raw('PRAGMA busy_timeout = 5000'));
  await client.run(raw('PRAGMA journal_mode = MEMORY'));
  await client.run(raw('PRAGMA temp_store = MEMORY'));
}
