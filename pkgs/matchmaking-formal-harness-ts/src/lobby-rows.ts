import type { MatchmakingImplSqlOptions } from '@pkgs/matchmaking-sql-server-ts/matchmaking';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import sql from '@pkgs/sql-root-shared-ts/sql';

export type MatchedRow = {
  readonly id: string;
  readonly owner_id: string;
  readonly match_id: string;
};

export type WaitingRow = {
  readonly id: string;
  readonly owner_id: string;
  readonly live: number | boolean;
  readonly current: number | boolean;
  readonly available: number | boolean;
};

export async function matchedRows(store: SqlClient): Promise<MatchedRow[]> {
  return store.query(
    sql<MatchedRow>`SELECT id, owner_id, match_id FROM matchmaking_matched ORDER BY id`
  );
}

export async function waitingRows(store: SqlClient): Promise<WaitingRow[]> {
  return store.query(sql<WaitingRow>`
    SELECT w.id, w.owner_id,
      CASE WHEN w.deleted_at IS NULL THEN 1 ELSE 0 END AS live,
      CASE WHEN o.current_id = w.id THEN 1 ELSE 0 END AS current,
      CASE WHEN o.available THEN 1 ELSE 0 END AS available
    FROM matchmaking_waiting AS w JOIN matchmaking_owners AS o ON o.id = w.owner_id
    ORDER BY w.id`);
}

export async function gameRows(
  store: SqlClient
): Promise<{ readonly id: string; readonly owners: string }[]> {
  return store.query(
    sql<{
      id: string;
      owners: string;
    }>`SELECT id, owners FROM mm_formal_games ORDER BY id`
  );
}

export const recordGame: NonNullable<
  MatchmakingImplSqlOptions['onFormed']
> = async (tx, formation) => {
  await tx.run(sql`INSERT INTO mm_formal_games (id, owners) VALUES (
      ${formation.matchId},
      ${JSON.stringify(formation.participants.map((p) => p.ownerId).sort())})`);
};

export function truthy(value: number | boolean): boolean {
  return value === true || value === 1;
}

export async function createGamesTable(store: SqlClient): Promise<void> {
  await store.run(
    sql`CREATE TABLE IF NOT EXISTS mm_formal_games (id TEXT PRIMARY KEY, owners TEXT NOT NULL)`
  );
}
