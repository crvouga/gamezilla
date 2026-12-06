import { assert } from '@pkgs/assert-root-shared-ts/singleton';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import sql, { join } from '@pkgs/sql-root-shared-ts/sql';
import { runSqlChunks } from '@pkgs/sql-root-shared-ts/sql-batches';

import { managedUpdatedAtIso } from './managed-columns';
import { topicRowId } from './tables';

const LEGACY_WALL_CLOCK_MIN = 10n ** 15n;

export type PushAppliedClock = {
  readonly now: () => number;
};

export function compareCheckpoint(a: string, b: string): number {
  try {
    const da = BigInt(a);
    const db = BigInt(b);
    if (da === db) return 0;
    return da < db ? -1 : 1;
  } catch {
    return a < b ? -1 : a > b ? 1 : 0;
  }
}

export function isLegacyWallClockCheckpoint(checkpoint: string): boolean {
  try {
    return BigInt(checkpoint) >= LEGACY_WALL_CLOCK_MIN;
  } catch {
    return false;
  }
}

export function isContiguousNext(
  lastPushSeq: string | null,
  pushSeq: string
): boolean {
  try {
    const baseline =
      lastPushSeq !== null && isLegacyWallClockCheckpoint(lastPushSeq)
        ? null
        : lastPushSeq;
    if (baseline === null) return true;
    return BigInt(pushSeq) === BigInt(baseline) + 1n;
  } catch {
    return false;
  }
}

export async function readLastPushSeq(
  db: SqlClient,
  topic: string,
  clock: PushAppliedClock
): Promise<string | null> {
  const rows = await db.query(sql<{ last_push_seq: string }>`
    SELECT last_push_seq FROM sync_engine_push_applied
    WHERE topic = ${topic}
      AND deleted_at IS NULL
    LIMIT 1
  `);
  const raw = rows[0]?.last_push_seq ?? null;
  if (raw === null) return null;
  if (!isLegacyWallClockCheckpoint(raw)) return raw;
  const ts = managedUpdatedAtIso(clock.now);
  await db.run(sql`
    UPDATE sync_engine_push_applied
    SET deleted_at = ${ts}, updated_at = ${ts}
    WHERE topic = ${topic}
      AND deleted_at IS NULL
  `);
  return null;
}

export async function isPushSeqStale(
  db: SqlClient,
  topic: string,
  pushSeq: string,
  clock: PushAppliedClock
): Promise<boolean> {
  const prev = await readLastPushSeq(db, topic, clock);
  if (prev === null) return false;
  return compareCheckpoint(pushSeq, prev) <= 0;
}

export async function raiseScopeCheckpoints(
  db: SqlClient,
  scopeHashes: readonly string[],
  checkpoint: string,
  clock: PushAppliedClock
): Promise<void> {
  if (scopeHashes.length === 0) return;
  const rows = await db.query(sql<{
    scope_hash: string;
    last_checkpoint: string | null;
  }>`
    SELECT scope_hash, last_checkpoint FROM sync_engine_scope_meta
    WHERE scope_hash IN (${join(scopeHashes.map((h) => sql`${h}`))})
      AND deleted_at IS NULL
  `);
  const behind = rows
    .filter(
      (row) =>
        row.last_checkpoint === null ||
        compareCheckpoint(checkpoint, row.last_checkpoint) > 0
    )
    .map((row) => row.scope_hash);
  if (behind.length === 0) return;
  const ts = managedUpdatedAtIso(clock.now);
  await db.run(sql`
    UPDATE sync_engine_scope_meta
    SET last_checkpoint = ${checkpoint}, updated_at = ${ts}
    WHERE scope_hash IN (${join(behind.map((h) => sql`${h}`))})
      AND deleted_at IS NULL
  `);
}

export async function recordPushApplied(
  db: SqlClient,
  topic: string,
  pushSeq: string,
  clock: PushAppliedClock
): Promise<void> {
  assert.ok(
    topic.length > 0,
    'sync_engine_push_applied topic must be non-empty'
  );
  assert.ok(
    pushSeq.length > 0,
    'sync_engine_push_applied sequence must be non-empty'
  );
  if (isLegacyWallClockCheckpoint(pushSeq)) {
    return;
  }
  for (let attempt = 0; attempt < 2; attempt += 1) {
    if (await raisePushApplied(db, topic, pushSeq, clock)) return;
  }
  throw new Error(
    `sync_engine_push_applied: could not record ${pushSeq} for ${topic}`
  );
}

async function raisePushApplied(
  db: SqlClient,
  topic: string,
  pushSeq: string,
  clock: PushAppliedClock
): Promise<boolean> {
  const prev = await readLastPushSeq(db, topic, clock);
  if (prev !== null && compareCheckpoint(pushSeq, prev) <= 0) return true;
  const ts = managedUpdatedAtIso(clock.now);
  const id = topicRowId(topic);
  const updated = await db.run(sql`
    UPDATE sync_engine_push_applied SET
      last_push_seq = ${pushSeq},
      updated_at = ${ts},
      deleted_at = NULL
    WHERE id = ${id}
  `);
  if (updated.changes > 0) return true;

  const inserted = await db.run(sql`
    INSERT INTO sync_engine_push_applied (
      rowid, id, topic, last_push_seq, created_at, updated_at, deleted_at
    )
    VALUES (
      (SELECT COALESCE(MAX(rowid), 0) + 1 FROM sync_engine_push_applied),
      ${id},
      ${topic},
      ${pushSeq},
      ${ts},
      ${ts},
      ${null}
    )
    ON CONFLICT (id) DO NOTHING
  `);
  return inserted.changes > 0;
}

export async function clearRemovedPushApplied(
  db: SqlClient,
  retainedTopics: ReadonlySet<string>,
  clock: PushAppliedClock
): Promise<void> {
  const ts = managedUpdatedAtIso(clock.now);
  const rows = await db.query(sql<{ topic: string }>`
    SELECT topic FROM sync_engine_push_applied
    WHERE deleted_at IS NULL
  `);
  const removed = rows
    .filter((row) => !retainedTopics.has(row.topic))
    .map((row) => row.topic);
  await runSqlChunks(removed, 200, async (chunk) => {
    await db.run(sql`
      UPDATE sync_engine_push_applied
      SET deleted_at = ${ts}, updated_at = ${ts}
      WHERE topic IN (${join(chunk)})
        AND deleted_at IS NULL
    `);
  });
}
