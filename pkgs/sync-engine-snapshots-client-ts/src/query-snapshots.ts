import type { SqlTx } from '@pkgs/sql-client-root-shared-ts/interface';
import sql, { join } from '@pkgs/sql-root-shared-ts/sql';
import {
  canonicalJson,
  hashResultSnapshot,
} from '@pkgs/sync-engine-shared-ts/canonical';
import type { ResultSnapshotWire } from '@pkgs/sync-engine-shared-ts/v2';

export type SnapshotKind = 'entities' | 'result';
export type SnapshotState = 'present' | 'denied';

export type SnapshotRow = {
  readonly scope_hash: string;
  readonly query_name: string;
  readonly kind: SnapshotKind;
  readonly state: SnapshotState;
  readonly value: string | null;
  readonly hash: string | null;
  readonly checkpoint: string | null;
  readonly sources: string | null;
  readonly period: string | null;
  readonly bytes: number | null;
  readonly retention: string | null;
  readonly validated_at: string | null;
  readonly source_as_of: string | null;
  readonly last_read_at: string | null;
};

export const SNAPSHOT_COLUMNS = sql`scope_hash, query_name, kind, state, value, hash, checkpoint, sources, period, bytes, retention, validated_at, source_as_of, last_read_at`;

export type SnapshotWrite = Omit<SnapshotRow, 'last_read_at'>;

export async function readSnapshotRow(
  db: Pick<SqlTx, 'query'>,
  scope: string
): Promise<SnapshotRow | null> {
  const rows = await db.query(sql<SnapshotRow>`
    SELECT ${SNAPSHOT_COLUMNS} FROM sync_engine_query_snapshots
    WHERE scope_hash = ${scope} AND deleted_at IS NULL
    LIMIT 1
  `);
  return rows[0] ?? null;
}

export async function upsertSnapshot(
  tx: SqlTx,
  row: SnapshotWrite,
  nowIso: string
): Promise<void> {
  const updated = await tx.run(sql`
    UPDATE sync_engine_query_snapshots SET
      query_name = ${row.query_name}, kind = ${row.kind}, state = ${row.state},
      value = ${row.value}, hash = ${row.hash}, checkpoint = ${row.checkpoint},
      sources = ${row.sources}, period = ${row.period}, bytes = ${row.bytes},
      retention = ${row.retention}, validated_at = ${row.validated_at},
      source_as_of = ${row.source_as_of}, updated_at = ${nowIso},
      deleted_at = NULL
    WHERE id = ${row.scope_hash}
  `);
  if (updated.changes > 0) return;
  await tx.run(sql`
    INSERT INTO sync_engine_query_snapshots (
      rowid, id, scope_hash, query_name, kind, state, value, hash, checkpoint,
      sources, period, bytes, retention, validated_at, source_as_of,
      last_read_at, created_at, updated_at, deleted_at
    )
    VALUES (
      (SELECT COALESCE(MAX(rowid), 0) + 1 FROM sync_engine_query_snapshots),
      ${row.scope_hash}, ${row.scope_hash}, ${row.query_name}, ${row.kind},
      ${row.state}, ${row.value}, ${row.hash}, ${row.checkpoint},
      ${row.sources}, ${row.period}, ${row.bytes}, ${row.retention},
      ${row.validated_at}, ${row.source_as_of}, ${nowIso}, ${nowIso},
      ${nowIso}, ${null}
    )
  `);
}

export function entitySnapshotWrite(args: {
  readonly scope: string;
  readonly queryName: string;
  readonly checkpoint: string | null;
  readonly hash: string | null;
  readonly validatedAt: string;
}): SnapshotWrite {
  return {
    scope_hash: args.scope,
    query_name: args.queryName,
    kind: 'entities',
    state: 'present',
    value: null,
    hash: args.hash,
    checkpoint: args.checkpoint,
    sources: null,
    period: null,
    bytes: 0,
    retention: null,
    validated_at: args.validatedAt,
    source_as_of: null,
  };
}

export function resultSnapshotWrite(args: {
  readonly scope: string;
  readonly queryName: string;
  readonly retention: string;
  readonly checkpoint: string;
  readonly hash: string;
  readonly result: ResultSnapshotWire;
  readonly validatedAt: string;
}): SnapshotWrite {
  const value = canonicalJson(args.result.value);
  return {
    scope_hash: args.scope,
    query_name: args.queryName,
    kind: 'result',
    state: 'present',
    value,
    hash: args.hash,
    checkpoint: args.checkpoint,
    sources: JSON.stringify([...args.result.sources].sort()),
    period: args.result.period,
    bytes: new TextEncoder().encode(value).byteLength,
    retention: args.retention,
    validated_at: args.validatedAt,
    source_as_of: args.result.sourceAsOf,
  };
}

export function deniedSnapshotWrite(args: {
  readonly scope: string;
  readonly queryName: string;
  readonly kind: SnapshotKind;
}): SnapshotWrite {
  return {
    scope_hash: args.scope,
    query_name: args.queryName,
    kind: args.kind,
    state: 'denied',
    value: null,
    hash: null,
    checkpoint: null,
    sources: null,
    period: null,
    bytes: 0,
    retention: null,
    validated_at: null,
    source_as_of: null,
  };
}

export function parseStoredSources(stored: string | null): readonly string[] {
  if (stored === null) return [];
  try {
    const parsed: unknown = JSON.parse(stored);
    return Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === 'string')
      : [];
  } catch {
    return [];
  }
}

export function parseStoredResultValue(row: SnapshotRow):
  | {
      readonly ok: true;
      readonly value: unknown;
    }
  | { readonly ok: false } {
  if (row.state !== 'present' || row.value === null) return { ok: false };
  try {
    return { ok: true, value: JSON.parse(row.value) as unknown };
  } catch {
    return { ok: false };
  }
}

export function storedResultIsIntact(row: SnapshotRow): boolean {
  const parsed = parseStoredResultValue(row);
  if (!parsed.ok || row.hash === null) return false;
  return (
    hashResultSnapshot({
      value: parsed.value,
      sources: parseStoredSources(row.sources),
      sourceAsOf: row.source_as_of,
      period: row.period,
    }) === row.hash
  );
}

export async function confirmSnapshot(
  db: SqlTx,
  scope: string,
  nowIso: string
): Promise<void> {
  await db.run(sql`
    UPDATE sync_engine_query_snapshots
    SET validated_at = ${nowIso}, updated_at = ${nowIso}
    WHERE scope_hash = ${scope} AND state = 'present' AND deleted_at IS NULL
  `);
}

export async function confirmSnapshots(
  db: SqlTx,
  scopes: readonly string[],
  nowIso: string
): Promise<void> {
  for (let offset = 0; offset < scopes.length; offset += 900) {
    const chunk = scopes.slice(offset, offset + 900);
    await db.run(sql`
      UPDATE sync_engine_query_snapshots
      SET validated_at = ${nowIso}, updated_at = ${nowIso}
      WHERE scope_hash IN (${join(chunk)})
        AND state = 'present' AND deleted_at IS NULL
    `);
  }
}

export async function presentEntitySnapshotScopes(
  db: SqlTx,
  scopes: readonly string[]
): Promise<Set<string>> {
  const present = new Set<string>();
  for (let offset = 0; offset < scopes.length; offset += 900) {
    const chunk = scopes.slice(offset, offset + 900);
    const rows = await db.query(sql<{ readonly scope_hash: string }>`
      SELECT scope_hash FROM sync_engine_query_snapshots
      WHERE scope_hash IN (${join(chunk)})
        AND state = 'present' AND deleted_at IS NULL
    `);
    for (const row of rows) present.add(row.scope_hash);
  }
  return present;
}

export async function touchSnapshotRead(
  db: SqlTx,
  scope: string,
  nowIso: string
): Promise<void> {
  await db.run(sql`
    UPDATE sync_engine_query_snapshots SET last_read_at = ${nowIso}
    WHERE scope_hash = ${scope} AND deleted_at IS NULL
  `);
}

export async function ensureEntitySnapshot(
  db: SqlTx,
  args: {
    readonly scope: string;
    readonly queryName: string;
    readonly nowIso: string;
  }
): Promise<void> {
  const existing = await readSnapshotRow(db, args.scope);
  if (existing !== null && existing.state === 'present') return;
  const basis = await db.query(sql<{
    last_checkpoint: string | null;
    last_hash: string | null;
  }>`
    SELECT last_checkpoint, last_hash FROM sync_engine_scope_meta
    WHERE scope_hash = ${args.scope} AND deleted_at IS NULL LIMIT 1
  `);
  await upsertSnapshot(
    db,
    entitySnapshotWrite({
      scope: args.scope,
      queryName: args.queryName,
      checkpoint: basis[0]?.last_checkpoint ?? null,
      hash: basis[0]?.last_hash ?? null,
      validatedAt: args.nowIso,
    }),
    args.nowIso
  );
}
