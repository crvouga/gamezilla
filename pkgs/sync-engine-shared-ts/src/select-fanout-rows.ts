import { assert } from '@pkgs/assert-root-shared-ts/singleton';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import sql, { ident, join } from '@pkgs/sql-root-shared-ts/sql';
import { querySqlChunks } from '@pkgs/sql-root-shared-ts/sql-batches';
import { MAX_FANOUT_BYTES, MAX_FANOUT_ROWS } from './bounds';
import type { QueryRow } from './v2';

const MAX_SQLITE_VARS = 999;

function assertTableName(table: string): void {
  assert.ok(/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(table), `bad table: ${table}`);
}

export async function selectFanoutRows(
  db: SqlClient,
  affected: Readonly<Record<string, readonly string[]>>
): Promise<Record<string, QueryRow[]>> {
  const entries: Array<{ readonly table: string; readonly unique: string[] }> =
    [];
  for (const [table, ids] of Object.entries(affected)) {
    if (ids.length === 0) continue;
    assertTableName(table);
    const unique = [...new Set(ids)];
    if (unique.length > MAX_FANOUT_ROWS) continue;
    entries.push({ table, unique });
  }
  const results = await Promise.all(
    entries.map(({ table, unique }) =>
      querySqlChunks(unique, MAX_SQLITE_VARS, (chunk) => {
        const idFrags = chunk.map((id) => sql`${id}`);
        return db.query(sql<QueryRow>`
          SELECT * FROM ${ident(table)}
          WHERE id IN (${join(idFrags)})
        `);
      })
    )
  );
  const out: Record<string, QueryRow[]> = {};
  for (const [index, entry] of entries.entries()) {
    const rows = results[index];
    if (rows !== undefined && rows.length > 0) out[entry.table] = rows;
  }
  return out;
}

export function mergeAffectedRows(
  parts: readonly Readonly<Record<string, readonly string[]>>[]
): Record<string, string[]> {
  const out: Record<string, Set<string>> = {};
  for (const part of parts) {
    for (const [table, ids] of Object.entries(part)) {
      let set = out[table];
      if (set === undefined) {
        set = new Set();
        out[table] = set;
      }
      for (const id of ids) set.add(id);
    }
  }
  const merged: Record<string, string[]> = {};
  for (const [table, set] of Object.entries(out)) {
    merged[table] = [...set];
  }
  return merged;
}

export function fanoutRowsWithinCap(
  rows: Readonly<Record<string, readonly QueryRow[]>>
): boolean {
  let count = 0;
  for (const list of Object.values(rows)) count += list.length;
  if (count > MAX_FANOUT_ROWS) return false;
  if (JSON.stringify(rows).length > MAX_FANOUT_BYTES) return false;
  return true;
}

export async function fanoutRowsForCapture(
  db: SqlClient,
  capture: {
    readonly tables: readonly string[];
    readonly ids: Readonly<Record<string, readonly string[]>>;
    readonly images: Readonly<Record<string, readonly QueryRow[]>>;
  }
): Promise<Record<string, QueryRow[]> | undefined> {
  if (Object.keys(capture.images).length > 0) {
    if (capture.tables.some((table) => capture.images[table] === undefined))
      return undefined;
    if (!fanoutRowsWithinCap(capture.images)) return undefined;
    const copy: Record<string, QueryRow[]> = {};
    for (const [table, rows] of Object.entries(capture.images)) {
      copy[table] = rows.map((r) => ({ ...r }));
    }
    return copy;
  }
  if (capture.tables.some((table) => capture.ids[table] === undefined))
    return undefined;
  const rows = await selectFanoutRows(db, capture.ids);
  if (Object.keys(rows).length === 0) return undefined;
  if (!fanoutRowsWithinCap(rows)) return undefined;
  return rows;
}
