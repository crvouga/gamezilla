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

type DigestHasher = {
  update(data: Uint8Array): unknown;
  digestHex(): string;
};

function createSha256Hasher(): DigestHasher {
  if (typeof Bun !== 'undefined' && typeof Bun.CryptoHasher === 'function') {
    const native = new Bun.CryptoHasher('sha256');
    return {
      update: (data) => native.update(data),
      digestHex: () => native.digest('hex'),
    };
  }
  const fallback = sha256.create();
  return {
    update: (data) => fallback.update(data),
    digestHex: () => bytesToHex(fallback.digest()),
  };
}

export function sha256Hex(text: string): string {
  if (typeof Bun !== 'undefined' && typeof Bun.CryptoHasher === 'function') {
    return new Bun.CryptoHasher('sha256').update(text).digest('hex');
  }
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

const STREAM_CHUNK_BYTES = 64 * 1024;
const LAYOUT_CACHE_LIMIT = 256;
const UTF8_ENCODER = new TextEncoder();
const EMPTY_OBJECT_BYTES = new Uint8Array([123, 125]);
const BOOL_TRUE_BYTES = new Uint8Array([34, 49, 34]);
const BOOL_FALSE_BYTES = new Uint8Array([34, 48, 34]);
const ARRAY_INDEX_KEY = /^(0|[1-9]\d{0,9})$/;
const SHARED_STREAM_BUFFER = new Uint8Array(STREAM_CHUNK_BYTES);
const SHARED_STREAM_LOCK = { busy: false };
const LAYOUT_CACHE = new Map<string, RowKeyLayout>();

type KeyEntry = {
  readonly key: string;
  readonly firstPrefixBytes: Uint8Array;
  readonly nextPrefixBytes: Uint8Array;
  readonly firstNullBytes: Uint8Array;
  readonly nextNullBytes: Uint8Array;
};

type RowKeyLayout = {
  readonly raw: readonly string[];
  readonly entries: readonly KeyEntry[];
};

function asArrayIndex(key: string): number {
  if (!ARRAY_INDEX_KEY.test(key)) return -1;
  const num = Number(key);
  return num <= 4_294_967_294 ? num : -1;
}

function compareRowKeys(a: string, b: string): number {
  const ai = asArrayIndex(a);
  const bi = asArrayIndex(b);
  if (ai >= 0 && bi >= 0) return ai - bi;
  if (ai >= 0) return -1;
  if (bi >= 0) return 1;
  return a < b ? -1 : a > b ? 1 : 0;
}

function buildRowLayout(raw: readonly string[]): RowKeyLayout {
  const cacheKey = `${String(raw.length)}\0${raw.join('\0')}`;
  const cached = LAYOUT_CACHE.get(cacheKey);
  if (cached !== undefined && sameKeyList(raw, cached.raw)) return cached;
  const sorted = [...raw].sort(compareRowKeys);
  const entries = sorted.map((key) => {
    const quoted = JSON.stringify(key);
    return {
      key,
      firstPrefixBytes: utf8ToBytes(`{${quoted}:`),
      nextPrefixBytes: utf8ToBytes(`,${quoted}:`),
      firstNullBytes: utf8ToBytes(`{${quoted}:null`),
      nextNullBytes: utf8ToBytes(`,${quoted}:null`),
    };
  });
  const layout: RowKeyLayout = { raw, entries };
  if (LAYOUT_CACHE.size >= LAYOUT_CACHE_LIMIT) {
    const oldest = LAYOUT_CACHE.keys().next().value;
    if (oldest !== undefined) LAYOUT_CACHE.delete(oldest);
  }
  LAYOUT_CACHE.set(cacheKey, layout);
  return layout;
}

function sameKeyList(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function writeAsciiSpan(buf: Uint8Array, pos: number, text: string): number {
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code >= 128) return -1;
    buf[pos + i] = code;
  }
  return pos + text.length;
}

function writeSafeJsonSpan(buf: Uint8Array, pos: number, text: string): number {
  buf[pos] = 34;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code < 32 || code > 127 || code === 34 || code === 92) return -1;
    buf[pos + 1 + i] = code;
  }
  buf[pos + 1 + text.length] = 34;
  return pos + 2 + text.length;
}

type HashStreamState = {
  readonly buf: Uint8Array;
  readonly shared: boolean;
  readonly hasher: DigestHasher;
  pos: number;
  totalBytes: number;
};

function flushStream(s: HashStreamState): void {
  if (s.pos === 0) return;
  s.hasher.update(s.buf.subarray(0, s.pos));
  s.totalBytes += s.pos;
  s.pos = 0;
}

function writeStreamByte(s: HashStreamState, byte: number): void {
  if (s.pos === s.buf.length) flushStream(s);
  s.buf[s.pos++] = byte;
}

function writeStreamBytes(s: HashStreamState, bytes: Uint8Array): void {
  if (s.pos + bytes.length > s.buf.length) flushStream(s);
  if (bytes.length > s.buf.length) {
    s.hasher.update(bytes);
    s.totalBytes += bytes.length;
    return;
  }
  s.buf.set(bytes, s.pos);
  s.pos += bytes.length;
}

function writeStreamUtf8(s: HashStreamState, text: string): void {
  let offset = 0;
  for (let step = 0; offset < text.length && step <= text.length; step++) {
    if (s.buf.length - s.pos < 4) flushStream(s);
    const slice = offset === 0 ? text : text.slice(offset);
    const res = UTF8_ENCODER.encodeInto(slice, s.buf.subarray(s.pos));
    s.pos += res.written;
    offset += res.read;
    if (res.read === 0) flushStream(s);
  }
}

function writeStreamText(s: HashStreamState, text: string): void {
  if (s.pos + text.length > s.buf.length && text.length <= s.buf.length) {
    flushStream(s);
  }
  if (s.pos + text.length <= s.buf.length) {
    const nextPos = writeAsciiSpan(s.buf, s.pos, text);
    if (nextPos >= 0) {
      s.pos = nextPos;
      return;
    }
  }
  writeStreamUtf8(s, text);
}

function writeStreamJsonString(s: HashStreamState, text: string): void {
  const needed = text.length + 2;
  if (s.pos + needed > s.buf.length && needed <= s.buf.length) {
    flushStream(s);
  }
  if (s.pos + needed <= s.buf.length) {
    const nextPos = writeSafeJsonSpan(s.buf, s.pos, text);
    if (nextPos >= 0) {
      s.pos = nextPos;
      return;
    }
  }
  writeStreamText(s, JSON.stringify(text));
}

function createHashStreamState(): HashStreamState {
  const shared = !SHARED_STREAM_LOCK.busy;
  if (shared) SHARED_STREAM_LOCK.busy = true;
  return {
    buf: shared ? SHARED_STREAM_BUFFER : new Uint8Array(STREAM_CHUNK_BYTES),
    shared,
    hasher: createSha256Hasher(),
    pos: 0,
    totalBytes: 0,
  };
}

function writeNonNullColumn(
  s: HashStreamState,
  prefix: Uint8Array,
  v: unknown
): void {
  if (typeof v === 'string') {
    writeStreamBytes(s, prefix);
    writeStreamJsonString(s, v);
    return;
  }
  if (typeof v === 'boolean') {
    writeStreamBytes(s, prefix);
    writeStreamBytes(s, v ? BOOL_TRUE_BYTES : BOOL_FALSE_BYTES);
    return;
  }
  if (typeof v === 'number') {
    writeStreamBytes(s, prefix);
    writeStreamJsonString(s, String(v));
    return;
  }
  const stored = sqliteWireValue(v);
  writeStreamBytes(s, prefix);
  writeStreamJsonString(s, String(stored));
}

function writeColumnValue(
  s: HashStreamState,
  entry: KeyEntry,
  v: unknown,
  wrote: boolean
): void {
  if (v === null) {
    writeStreamBytes(s, wrote ? entry.nextNullBytes : entry.firstNullBytes);
    return;
  }
  const prefix = wrote ? entry.nextPrefixBytes : entry.firstPrefixBytes;
  writeNonNullColumn(s, prefix, v);
}

function writeEncodedRow(
  s: HashStreamState,
  row: Readonly<Record<string, unknown>>,
  layout: RowKeyLayout
): void {
  let wrote = false;
  for (const entry of layout.entries) {
    const v = row[entry.key];
    if (v === undefined) continue;
    writeColumnValue(s, entry, v, wrote);
    wrote = true;
  }
  if (!wrote) writeStreamBytes(s, EMPTY_OBJECT_BYTES);
  else writeStreamByte(s, 125);
}

function rowIdText(row: Readonly<Record<string, unknown>>): string {
  const id = row['id'];
  if (typeof id === 'string') return id;
  return id == null ? '' : String(id);
}

function compareRowsById(
  a: Readonly<Record<string, unknown>>,
  b: Readonly<Record<string, unknown>>
): number {
  const aid = rowIdText(a);
  const bid = rowIdText(b);
  return aid < bid ? -1 : aid > bid ? 1 : 0;
}

function sortedRowsById(
  src: readonly Readonly<Record<string, unknown>>[]
): readonly Readonly<Record<string, unknown>>[] {
  let prev = '';
  for (let i = 0; i < src.length; i++) {
    const row = src[i];
    if (row === undefined) continue;
    const id = rowIdText(row);
    if (i > 0 && id < prev) return [...src].sort(compareRowsById);
    prev = id;
  }
  return src;
}

function encodeTableRows(
  s: HashStreamState,
  name: string,
  rows: readonly Readonly<Record<string, unknown>>[]
): void {
  writeStreamByte(s, 0);
  writeStreamText(s, name);
  writeStreamByte(s, 0);
  writeStreamText(s, String(rows.length));
  let cached: RowKeyLayout | null = null;
  for (const row of rows) {
    writeStreamByte(s, 0);
    const rawKeys = Object.keys(row);
    if (cached === null || !sameKeyList(rawKeys, cached.raw)) {
      cached = buildRowLayout(rawKeys);
    }
    writeEncodedRow(s, row, cached);
  }
}

function hashTables(
  tables: Readonly<Record<string, readonly Record<string, unknown>[]>>
): string {
  const s = createHashStreamState();
  try {
    observeSyncNow('encode', () => writeStreamText(s, 'hqtv2'));
    const tableNames = Object.keys(tables).sort();
    for (const name of tableNames) {
      const src = tables[name] ?? [];
      const rows = observeSyncNow('sort', () => sortedRowsById(src));
      observeSyncNow('encode', () => encodeTableRows(s, name, rows));
    }
    activeSpan()?.setAttribute(ATTR.APP_SYNC_BYTES, s.totalBytes + s.pos);
    return observeSyncNow('digest', () => {
      flushStream(s);
      return s.hasher.digestHex();
    });
  } finally {
    if (s.shared) SHARED_STREAM_LOCK.busy = false;
  }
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
