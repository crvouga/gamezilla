import { assert } from '@pkgs/assert-root-shared-ts/singleton';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import sql, { bulk, ident, join } from '@pkgs/sql-root-shared-ts/sql';

import { FRAMEWORK_TABLE_NAMES } from '@pkgs/sync-engine-shared-ts/framework-server-ddl';
import {
  optimisticPeerRowId,
  SYNC_ENGINE_OPTIMISTIC_PEER_ROWS,
} from '@pkgs/sync-engine-shared-ts/tables';
import type { WriteCaptureSnapshot } from '@pkgs/sync-engine-shared-ts/write-capture';
import { markOptimisticPeerRowsPresent } from './optimistic-peer-rows';

const FRAMEWORK_TABLE_SET: ReadonlySet<string> = new Set(FRAMEWORK_TABLE_NAMES);
const MAX_SQLITE_VARS = 999;

function assertTableName(table: string): void {
  assert.ok(/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(table), `bad table: ${table}`);
}

function chunksOf<Item>(items: readonly Item[], size: number): Item[][] {
  const count = Math.ceil(items.length / size);
  return Array.from({ length: count }, (_, index) =>
    items.slice(index * size, (index + 1) * size)
  );
}

export async function recordOptimisticOwnRows(
  tx: SqlClient,
  mutationId: string,
  capture: WriteCaptureSnapshot,
  nowIso: string
): Promise<void> {
  for (const [table, ids] of Object.entries(capture.ids)) {
    if (FRAMEWORK_TABLE_SET.has(table)) continue;
    assertTableName(table);
    const unique = [...new Set(ids.filter((id) => id.length > 0))];
    if (unique.length === 0) continue;
    markOptimisticPeerRowsPresent(tx);
    const maxRows = Math.max(1, Math.floor(MAX_SQLITE_VARS / 7));
    for (const chunk of chunksOf(unique, maxRows)) {
      const data = chunk.map(
        (id) =>
          [
            optimisticPeerRowId(table, id),
            table,
            id,
            mutationId,
            nowIso,
            nowIso,
            null,
          ] as const
      );
      await tx.run(sql`
        DELETE FROM ${ident(SYNC_ENGINE_OPTIMISTIC_PEER_ROWS)}
        WHERE table_name = ${table}
          AND row_id IN (${join(chunk.map((id) => sql`${id}`))})
      `);
      await tx.run(sql`
        INSERT INTO ${ident(SYNC_ENGINE_OPTIMISTIC_PEER_ROWS)} (
          id, table_name, row_id, mutation_id,
          created_at, updated_at, deleted_at
        )
        VALUES ${bulk(data)}
        ON CONFLICT (id) DO UPDATE SET
          mutation_id = excluded.mutation_id,
          updated_at = excluded.updated_at,
          deleted_at = NULL
      `);
    }
  }
}

export async function clearOptimisticRowsForMutation(
  tx: SqlClient,
  mutationId: string,
  nowIso: string
): Promise<void> {
  await tx.run(sql`
    UPDATE ${ident(SYNC_ENGINE_OPTIMISTIC_PEER_ROWS)}
    SET deleted_at = ${nowIso}, updated_at = ${nowIso}
    WHERE mutation_id = ${mutationId}
      AND deleted_at IS NULL
  `);
}
