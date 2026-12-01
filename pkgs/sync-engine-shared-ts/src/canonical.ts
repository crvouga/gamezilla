import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils.js';
import { ATTR } from '@pkgs/observability-root-shared-ts/attributes';
import {
  activeSpan,
  observeSyncNow,
} from '@pkgs/observability-root-shared-ts/span';
import { sqliteWireValue } from './sqlite-wire-value';

export function canonicalJson(value: unknown): string {
  return JSON.stringify(sortValue(value));
}

function hasToJson(value: object): value is { toJSON(): unknown } {
  return typeof (value as { toJSON?: unknown }).toJSON === 'function';
}

function sortValue(value: unknown): unknown {
  if (value === undefined) return null;
  if (value === null || typeof value !== 'object') return value;
  if (hasToJson(value)) return sortValue(value.toJSON());
  if (Array.isArray(value)) return value.map(sortValue);
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  const out = Object.create(null) as Record<string, unknown>;
  for (const key of keys) {
    const v = obj[key];
    if (v !== undefined) out[key] = sortValue(v);
  }
  return out;
}

export function sha256Hex(text: string): string {
  return bytesToHex(sha256(utf8ToBytes(text)));
}

export function scopeHash(
  queryName: string,
  params: unknown,
  qualifier?: string
): string {
  const base = `${queryName}\0${canonicalJson(params)}`;
  return sha256Hex(qualifier === undefined ? base : `${base}\0${qualifier}`);
}

export function resultScopeQualifier(args: {
  readonly version: number;
  readonly period: string | null;
  readonly actorId: string;
}): string {
  const base = `v${String(args.version)}\0a:${args.actorId}`;
  return args.period === null ? base : `${base}\0p:${args.period}`;
}

export function hashResultSnapshot(snapshot: {
  readonly value: unknown;
  readonly sources: readonly string[];
  readonly sourceAsOf: string | null;
  readonly period: string | null;
}): string {
  return sha256Hex(
    [
      'hqrv1',
      canonicalJson(snapshot.value),
      canonicalJson([...snapshot.sources].sort()),
      snapshot.sourceAsOf ?? '',
      snapshot.period ?? '',
    ].join('\0')
  );
}

function storedRow(row: Readonly<Record<string, unknown>>): string {
  const out = Object.create(null) as Record<string, string | null>;
  for (const key of Object.keys(row).sort()) {
    const v = row[key];
    if (v === undefined) continue;
    const stored = sqliteWireValue(v);
    out[key] = stored === null ? null : String(stored);
  }
  return JSON.stringify(out);
}

function hashTables(
  tables: Readonly<Record<string, readonly Record<string, unknown>[]>>
): string {
  const parts: string[] = ['hqtv2'];
  const tableNames = Object.keys(tables).sort();
  for (const name of tableNames) {
    parts.push(name);
    const rows = [...(tables[name] ?? [])];
    observeSyncNow('sort', () =>
      rows.sort((a, b) => {
        const aid = String(a['id'] ?? '');
        const bid = String(b['id'] ?? '');
        return aid < bid ? -1 : aid > bid ? 1 : 0;
      })
    );
    parts.push(String(rows.length));
    observeSyncNow('encode', () => {
      for (const row of rows) parts.push(storedRow(row));
    });
  }
  const bytes = observeSyncNow('encode', () => utf8ToBytes(parts.join('\0')));
  activeSpan()?.setAttribute(ATTR.APP_SYNC_BYTES, bytes.byteLength);
  return observeSyncNow('digest', () => bytesToHex(sha256(bytes)));
}

export function hashQueryTables(
  tables: Readonly<Record<string, readonly Record<string, unknown>[]>>
): string {
  return observeSyncNow('hash', () => hashTables(tables), {
    [ATTR.APP_SYNC_ROWS]: Object.values(tables).reduce(
      (sum, rows) => sum + rows.length,
      0
    ),
    [ATTR.APP_SYNC_TABLES]: Object.keys(tables).length,
  });
}
