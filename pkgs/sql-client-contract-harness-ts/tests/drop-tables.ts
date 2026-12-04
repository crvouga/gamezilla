import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import { raw } from '@pkgs/sql-root-shared-ts/sql';
import { harnessLogger } from './harness-helpers';
import type { SqlDialect } from './types';

export async function dropTables(
  client: SqlClient,
  tables: readonly string[],
  dialect: SqlDialect = 'postgres'
): Promise<void> {
  for (const table of tables) {
    try {
      const cascade = dialect === 'postgres' ? ' CASCADE' : '';
      await client.run(
        raw(`DROP TABLE IF EXISTS ${quoteIdent(table)}${cascade}`)
      );
    } catch (error: unknown) {
      harnessLogger.warn(`dropTables: could not drop ${table}`, {
        error: String(error),
      });
    }
  }
}

function quoteIdent(name: string): string {
  if (!/^[a-z_][a-z0-9_]*$/i.test(name)) {
    throw new Error(`dropTables: invalid table name ${name}`);
  }
  return `"${name}"`;
}
