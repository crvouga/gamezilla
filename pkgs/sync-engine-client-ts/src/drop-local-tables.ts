// @sql-vendor-ok
import { asPhysicalIdent } from '@pkgs/db-schema-root-shared-ts/index-fingerprint';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import { raw } from '@pkgs/sql-root-shared-ts/sql';

export async function dropSqliteTables(
  client: SqlClient,
  names: readonly string[],
  existing: ReadonlySet<string>
): Promise<void> {
  const physical = new Map(
    Array.from(existing, (name) => [name.toLowerCase(), name])
  );
  for (const name of names) {
    const key = name.toLowerCase();
    for (const candidate of [key, `_old_${key}`]) {
      const table = physical.get(candidate);
      if (table !== undefined) {
        await client.run(
          raw(`DROP TABLE IF EXISTS "${asPhysicalIdent(table)}"`)
        );
      }
    }
  }
}
