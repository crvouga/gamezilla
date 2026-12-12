import {
  POPULATION_DIRECTORY_PAGE_SIZE,
  type SyntheticPopulationDirectoryPage,
} from '@libs/synthetic-population-shared-ts/population-views';
import sql, { idents } from '@pkgs/sql-root-shared-ts/sql';
import type { QueryRow } from '@pkgs/sync-engine-shared-ts/v2';
import {
  type PopulationReadDb,
  selectRows,
  userRowSchema,
} from './population-rows';
import { userViewOf } from './population-view-mappers';
import type { UserRecord } from './records';
import { USER_COLUMNS } from './synthetic-population-reads';

const SEARCH_SCAN_LIMIT = 2_000;

export type SyntheticPopulationDirectoryInput = {
  readonly q: string;
  readonly cursor?: string | null;
  readonly limit?: number;
};

function matchesDirectorySearch(row: UserRecord, needle: string): boolean {
  const haystack =
    `${row.username} ${row.id} ${row.activity} ${row.region} ${row.worker_id ?? ''}`.toLowerCase();
  return haystack.includes(needle);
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
  const queryLimit =
    needle.length === 0 ? limit + 1 : Math.max(limit + 1, SEARCH_SCAN_LIMIT);
  const rows = await selectRows(
    db,
    sql<QueryRow>`
    SELECT ${idents(USER_COLUMNS)} FROM population_users
    WHERE deleted_at IS NULL AND id > ${after}
    ORDER BY id LIMIT ${queryLimit}
  `,
    userRowSchema
  );
  const matched =
    needle.length === 0
      ? rows
      : rows.filter((row) => matchesDirectorySearch(row, needle));
  const page = matched.slice(0, limit);
  return {
    users: page.map(userViewOf),
    nextCursor: nextCursorOf(matched, limit),
  };
}
