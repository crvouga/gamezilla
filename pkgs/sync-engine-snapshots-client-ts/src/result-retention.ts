import type { SqlTx } from '@pkgs/sql-client-root-shared-ts/interface';
import sql, { join } from '@pkgs/sql-root-shared-ts/sql';
import {
  MAX_RETAINED_RESULT_BYTES,
  MAX_RETAINED_RESULT_SCOPES,
} from '@pkgs/sync-engine-shared-ts/v2';

export type RetentionLimits = {
  readonly maxScopes: number;
  readonly maxBytes: number;
};

export const DEFAULT_RETENTION_LIMITS: RetentionLimits = {
  maxScopes: MAX_RETAINED_RESULT_SCOPES,
  maxBytes: MAX_RETAINED_RESULT_BYTES,
};

export type RetainedResult = {
  readonly scope_hash: string;
  readonly retention: string | null;
  readonly bytes: number | null;
  readonly last_read_at: string | null;
  readonly validated_at: string | null;
};

function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function evictionOrder(a: RetainedResult, b: RetainedResult): number {
  const tier = (row: RetainedResult) => (row.retention === 'essential' ? 1 : 0);
  if (tier(a) !== tier(b)) return tier(a) - tier(b);
  const read = compareText(a.last_read_at ?? '', b.last_read_at ?? '');
  if (read !== 0) return read;
  const validated = compareText(a.validated_at ?? '', b.validated_at ?? '');
  if (validated !== 0) return validated;
  return compareText(a.scope_hash, b.scope_hash);
}

export function chooseEvictions(
  retained: readonly RetainedResult[],
  pinned: ReadonlySet<string>,
  limits: RetentionLimits
): readonly string[] {
  let count = retained.length;
  let bytes = retained.reduce((sum, row) => sum + (row.bytes ?? 0), 0);
  const evicted: string[] = [];
  const candidates = retained
    .filter((row) => !pinned.has(row.scope_hash))
    .sort(evictionOrder);
  for (const row of candidates) {
    if (count <= limits.maxScopes && bytes <= limits.maxBytes) break;
    evicted.push(row.scope_hash);
    count -= 1;
    bytes -= row.bytes ?? 0;
  }
  return evicted;
}

export async function evictRetainedResults(
  tx: SqlTx,
  pinned: ReadonlySet<string>,
  limits: RetentionLimits
): Promise<readonly string[]> {
  const retained = await tx.query(sql<RetainedResult>`
    SELECT scope_hash, retention, bytes, last_read_at, validated_at
    FROM sync_engine_query_snapshots
    WHERE kind = 'result' AND state = 'present' AND deleted_at IS NULL
  `);
  const evicted = chooseEvictions(retained, pinned, limits);
  if (evicted.length === 0) return evicted;
  await tx.run(sql`
    DELETE FROM sync_engine_query_snapshots
    WHERE scope_hash IN (${join(evicted.map((scope) => sql`${scope}`))})
  `);
  return evicted;
}
