import sql, { ident } from '@pkgs/sql-root-shared-ts/sql';

import type { MutationDb } from './mutations-types';

export const LIVE_ROW_SQL = sql`deleted_at IS NULL`;

export async function softDeleteById(
  tx: MutationDb,
  table: string,
  id: string,
  now: string
): Promise<void> {
  await tx.run(sql`
    UPDATE ${ident(table)}
    SET deleted_at = ${now}
    WHERE id = ${id} AND deleted_at IS NULL
  `);
}
