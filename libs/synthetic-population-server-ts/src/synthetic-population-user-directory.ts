import {
  POPULATION_DIRECTORY_PAGE_SIZE,
  type SyntheticPopulationDirectoryPage,
} from '@libs/synthetic-population-shared-ts/population-views';
import sql, { raw } from '@pkgs/sql-root-shared-ts/sql';
import { userViewOf } from './population-view-mappers';
import {
  normalizeUser,
  type PopulationReadDb,
  type StoredUserRecord,
  USER_COLUMNS,
} from './synthetic-population-reads';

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

export async function readSyntheticPopulationDirectory(
  db: PopulationReadDb,
  input: SyntheticPopulationDirectoryInput
): Promise<SyntheticPopulationDirectoryPage> {
  const limit = input.limit ?? POPULATION_DIRECTORY_PAGE_SIZE;
  const needle = input.q.toLowerCase();
  const after = input.cursor ?? '';
  const rows = await db.query(sql<StoredUserRecord>`
    SELECT ${raw(USER_COLUMNS)} FROM population_users
    WHERE deleted_at IS NULL AND id > ${after}
      AND ${matching(needle)}
    ORDER BY id LIMIT ${limit + 1}
  `);
  const page = rows.slice(0, limit);
  return {
    users: page.map((stored) => userViewOf(normalizeUser(stored))),
    nextCursor: rows.length > limit ? page.at(-1)!.id : null,
  };
}
