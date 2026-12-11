import { sortByName } from '@pkgs/db-indexes-root-shared-ts/compare';
import type { UsageInfo } from '@pkgs/db-indexes-root-shared-ts/types';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import { unsafe } from '@pkgs/sql-root-shared-ts/sql';

const MIN_TRACKED_SERVER_VERSION = 150_000;

export async function readIndexUsage(client: SqlClient): Promise<UsageInfo[]> {
  const rows = await client.query(
    unsafe<{ indexrelname: string; idx_scan: number; epoch: string | null }>(`
      WITH stats_epoch AS (
        SELECT CASE
          WHEN current_setting('server_version_num')::int >= ${String(MIN_TRACKED_SERVER_VERSION)}
          THEN COALESCE(MAX(stats_reset)::text, '') || '@' ||
            pg_postmaster_start_time()::text
          END AS epoch
        FROM pg_stat_database
        WHERE datname = current_database()
      )
      SELECT s.indexrelname, COALESCE(s.idx_scan, 0)::bigint AS idx_scan,
        e.epoch
      FROM pg_stat_user_indexes s
      CROSS JOIN stats_epoch e
      WHERE s.schemaname = current_schema()
      ORDER BY s.indexrelname
    `)
  );
  return sortByName(
    rows.map((r) => ({
      name: r.indexrelname,
      scans: Number(r.idx_scan),
      epoch: r.epoch,
    }))
  );
}

export async function indexBuildInProgress(
  client: SqlClient,
  name: string
): Promise<boolean> {
  const rows = await client.query(
    unsafe<{ building: number }>(`
      SELECT count(*)::int AS building
      FROM pg_stat_progress_create_index p
      JOIN pg_class c ON c.oid = p.index_relid
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = current_schema() AND c.relname = '${name.replace(/'/g, "''")}'
    `)
  );
  return (rows[0]?.building ?? 0) > 0;
}
