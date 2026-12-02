import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils.js';
import { ATTR } from '@pkgs/observability-root-shared-ts/attributes';
import {
  activeSpan,
  observeSyncNow,
} from '@pkgs/observability-root-shared-ts/span';
import { sqliteWireValue } from './sqlite-wire-value';

export function canonicalJson(value: unknown): string {
  if (value === undefined) return 'null';
  return JSON.stringify(value, sortedKeysReplacer);
}

function sortedKeysReplacer(_key: string, value: unknown): unknown {
  if (value === undefined) return undefined;
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return value;
  }
  return sortedRecord(value);
}

function codeUnitOrder(left: string, right: string): number {
  if (left < right) return -1;
  return left > right ? 1 : 0;
}

function sortedRecord(value: object): Record<string, unknown> {
  const entries = Object.entries(value).sort(([left], [right]) =>
    codeUnitOrder(left, right)
  );
  return Object.fromEntries(entries);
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
  const stored = Object.keys(row)
    .sort()
    .flatMap((key) => {
      const value = row[key];
      if (value === undefined) return [];
      const wire = sqliteWireValue(value);
      return [[key, wire === null ? null : String(wire)] as const];
    });
  return JSON.stringify(Object.fromEntries(stored));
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
