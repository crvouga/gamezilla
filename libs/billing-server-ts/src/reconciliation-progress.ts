import type { SqlTx } from '@pkgs/sql-client-root-shared-ts/interface';
import sql from '@pkgs/sql-root-shared-ts/sql';

export type DiscoveryProgress = {
  readonly provider: string;
  readonly cursor: string | null;
  readonly generation: number;
  readonly scanStartedAtMs: number | null;
  readonly lastFullScanAtMs: number | null;
  readonly retryAtMs: number | null;
  readonly failures: number;
  readonly unavailableSinceMs: number | null;
  readonly createdAtMs: number;
};

type ProgressRow = {
  readonly provider: string;
  readonly cursor: string | null;
  readonly generation: number | string;
  readonly scan_started_at: string | Date | null;
  readonly last_full_scan_at: string | Date | null;
  readonly retry_at: string | Date | null;
  readonly failures: number | string;
  readonly unavailable_since: string | Date | null;
  readonly created_at: string | Date;
};

function msOf(value: string | Date | null): number | null {
  return value === null ? null : new Date(value).getTime();
}

function isoOf(ms: number | null): string | null {
  return ms === null ? null : new Date(ms).toISOString();
}

function progressOf(row: ProgressRow): DiscoveryProgress {
  return {
    provider: row.provider,
    cursor: row.cursor,
    generation: Number(row.generation),
    scanStartedAtMs: msOf(row.scan_started_at),
    lastFullScanAtMs: msOf(row.last_full_scan_at),
    retryAtMs: msOf(row.retry_at),
    failures: Number(row.failures),
    unavailableSinceMs: msOf(row.unavailable_since),
    createdAtMs: msOf(row.created_at) ?? 0,
  };
}

export async function readReconciliationProgress(
  db: Pick<SqlTx, 'query'>
): Promise<readonly DiscoveryProgress[]> {
  const rows = await db.query(sql<ProgressRow>`
    SELECT provider, cursor, generation, scan_started_at, last_full_scan_at,
           retry_at, failures, unavailable_since, created_at
      FROM billing_reconciliation_progress
     WHERE deleted_at IS NULL
     ORDER BY provider
  `);
  return rows.map(progressOf);
}

export class ReconciliationProgressRepository {
  constructor(private readonly tx: SqlTx) {}

  async claim(
    provider: string,
    nowMs: number
  ): Promise<DiscoveryProgress | null> {
    const nowIso = new Date(nowMs).toISOString();
    await this.tx.run(sql`
      INSERT INTO billing_reconciliation_progress (
        id, created_at, updated_at, deleted_at, provider, cursor, generation,
        scan_started_at, last_full_scan_at, retry_at, failures,
        unavailable_since
      ) VALUES (
        ${provider}, ${nowIso}, ${nowIso}, ${null}, ${provider}, ${null}, ${0},
        ${null}, ${null}, ${null}, ${0}, ${null}
      )
      ON CONFLICT (id) DO NOTHING
    `);
    const rows = await this.tx.query(sql<ProgressRow>`
      SELECT provider, cursor, generation, scan_started_at, last_full_scan_at,
             retry_at, failures, unavailable_since, created_at
        FROM billing_reconciliation_progress
       WHERE id = ${provider}
    `);
    const row = rows[0];
    if (row === undefined) return null;
    const read = progressOf(row);
    const claimed = await this.tx.run(sql`
      UPDATE billing_reconciliation_progress
         SET generation = ${read.generation + 1}, updated_at = ${nowIso}
       WHERE id = ${provider} AND generation = ${read.generation}
    `);
    return claimed.changes === 0
      ? null
      : { ...read, generation: read.generation + 1 };
  }

  async save(progress: DiscoveryProgress, nowMs: number): Promise<void> {
    const saved = await this.tx.run(sql`
      UPDATE billing_reconciliation_progress
         SET cursor = ${progress.cursor},
             scan_started_at = ${isoOf(progress.scanStartedAtMs)},
             last_full_scan_at = ${isoOf(progress.lastFullScanAtMs)},
             retry_at = ${isoOf(progress.retryAtMs)},
             failures = ${progress.failures},
             unavailable_since = ${isoOf(progress.unavailableSinceMs)},
             updated_at = ${new Date(nowMs).toISOString()}
       WHERE id = ${progress.provider} AND generation = ${progress.generation}
    `);
    if (saved.changes === 0)
      throw new Error(
        `billing discovery: ${progress.provider} progress moved under this run`
      );
  }
}
