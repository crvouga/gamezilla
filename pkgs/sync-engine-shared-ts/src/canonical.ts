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
  return 'toJSON' in value && typeof value.toJSON === 'function';
}

type SortTask = {
  readonly input: unknown;
  readonly place: (sorted: unknown) => void;
};

const CANONICAL_STEP_LIMIT = 10_000_000;

function sortValue(root: unknown): unknown {
  let sorted: unknown = null;
  const pending: SortTask[] = [
    {
      input: root,
      place: (value) => {
        sorted = value;
      },
    },
  ];
  for (let step = 0; step < CANONICAL_STEP_LIMIT; step++) {
    const task = pending.pop();
    if (task === undefined) return sorted;
    sortStep(task, pending);
  }
  throw new RangeError('canonicalJson: value exceeds the traversal step limit');
}

function sortStep(task: SortTask, pending: SortTask[]): void {
  const { input, place } = task;
  if (input === undefined) {
    place(null);
    return;
  }
  if (input === null || typeof input !== 'object') {
    place(input);
    return;
  }
  if (hasToJson(input)) {
    pending.push({ input: input.toJSON(), place });
    return;
  }
  if (Array.isArray(input)) {
    placeArray(input, place, pending);
    return;
  }
  placeObject(input, place, pending);
}

function placeArray(
  items: readonly unknown[],
  place: (sorted: unknown) => void,
  pending: SortTask[]
): void {
  const sortedItems: unknown[] = new Array<unknown>(items.length);
  for (const [index, item] of items.entries()) {
    pending.push({
      input: item,
      place: (sorted) => {
        sortedItems[index] = sorted;
      },
    });
  }
  place(sortedItems);
}

function placeObject(
  record: object,
  place: (sorted: unknown) => void,
  pending: SortTask[]
): void {
  const sortedRecord: Record<string, unknown> = Object.create(null);
  for (const key of Object.keys(record).sort()) {
    const value: unknown = Reflect.get(record, key);
    if (value === undefined) continue;
    sortedRecord[key] = null;
    pending.push({
      input: value,
      place: (sorted) => {
        sortedRecord[key] = sorted;
      },
    });
  }
  place(sortedRecord);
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
  const out: Record<string, string | null> = Object.create(null);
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
