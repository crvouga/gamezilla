import {
  POPULATION_DIRECTORY_PAGE_SIZE,
  type SyntheticPopulationDirectoryPage,
} from '@libs/synthetic-population-shared-ts/population-views';
import sql, { raw } from '@pkgs/sql-root-shared-ts/sql';
import type { QueryRow } from '@pkgs/sync-engine-shared-ts/v2';
import {
  type PopulationReadDb,
  selectRows,
  userRowSchema,
} from './population-rows';
import { userViewOf } from './population-view-mappers';
import { USER_COLUMNS } from './synthetic-population-reads';

export type SyntheticPopulationDirectoryInput = {
  readonly q: string;
  readonly cursor?: string | null;
  readonly limit?: number;
};

function matching(needle: string) {
  if (needle.length === 0) return sql`1 = 1`;
  const haystack = sql`LOWER(username || ' ' || id || ' ' || activity || ' ' || region || ' ' || COALESCE(worker_id, ''))`;
  return sql`REPLACE(${haystack}, ${needle}, '') <> ${haystack}`;
}

function nextCursorOf(
  rows: readonly { readonly id: string }[],
  limit: number
): string | null {
  if (rows.length <= limit) return null;
  return rows[limit - 1]?.id ?? null;
}

export async function readSyntheticPopulationDirectory(
  db: PopulationReadDb,
  input: SyntheticPopulationDirectoryInput
): Promise<SyntheticPopulationDirectoryPage> {
  const limit = input.limit ?? POPULATION_DIRECTORY_PAGE_SIZE;
  const needle = input.q.toLowerCase();
  const after = input.cursor ?? '';
  const rows = await selectRows(
    db,
    sql<QueryRow>`
    SELECT ${raw(USER_COLUMNS)} FROM population_users
    WHERE deleted_at IS NULL AND id > ${after}
      AND ${matching(needle)}
    ORDER BY id LIMIT ${limit + 1}
  `,
    userRowSchema
  );
  const page = rows.slice(0, limit);
  return {
    users: page.map(userViewOf),
    nextCursor: nextCursorOf(rows, limit),
  };
}
