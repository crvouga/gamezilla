import type { IosLobbyCounts } from './ios-lobby-copy';

const MAGIC = [
  83, 81, 76, 105, 116, 101, 32, 102, 111, 114, 109, 97, 116, 32, 51,
] as const;
const TABLE = [116, 97, 98, 108, 101] as const;
const SPACES = [115, 112, 97, 99, 101, 115] as const;
const LEAF_TABLE = 0x0d;
const INTERIOR_TABLE = 0x05;
const WALK_LIMIT = 128;
const MAX_SNAPSHOT_CHARS = 4_000_000;

type DatabasePages = {
  readonly bytes: Uint8Array;
  readonly size: number;
  readonly usable: number;
  readonly seen: Uint8Array;
  readonly stack: number[];
};

export function iosLobbyEmptySnapshotCounts(
  pages: readonly (boolean | null)[]
): IosLobbyCounts | null {
  if (pages.length === 0) return null;
  for (const page of pages) {
    if (page !== true) return null;
  }
  return { hosted: 0, live: 0 };
}

export function iosSnapshotBytes(value: string): Uint8Array | null {
  if (value.length === 0 || value.length > MAX_SNAPSHOT_CHARS) return null;
  try {
    return bytesFromBinary(atob(value));
  } catch (error: unknown) {
    return rejectedBytes(error);
  }
}

export function iosSnapshotSpacesEmpty(bytes: Uint8Array): boolean | null {
  const size = databasePageSize(bytes);
  const reserved = bytes[20] ?? 0;
  if (size === null || readU32(bytes, 56) !== 1 || reserved >= size)
    return null;
  const root = spacesRootPage(databasePages(bytes, size, size - reserved));
  if (root === null) return null;
  return spacesLeafEmpty(bytes, root, size);
}

function rejectedBytes(error: unknown): null {
  if (error instanceof Error) return null;
  return null;
}

function bytesFromBinary(binary: string): Uint8Array {
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

function databasePages(
  bytes: Uint8Array,
  size: number,
  usable: number
): DatabasePages {
  return {
    bytes,
    size,
    usable,
    seen: new Uint8Array(Math.floor(bytes.length / size) + 1),
    stack: [1],
  };
}

function databasePageSize(bytes: Uint8Array): number | null {
  if (bytes.length < 100 || !sameBytes(bytes, 0, MAGIC)) return null;
  const size = readU16(bytes, 16);
  const page = size === 1 ? 65536 : size;
  if (page < 512 || page > 65536 || (page & (page - 1)) !== 0) return null;
  if (bytes.length < page) return null;
  return page;
}

function spacesRootPage(db: DatabasePages): number | null {
  for (let guard = 0; guard < WALK_LIMIT; guard += 1) {
    if (db.stack.length === 0) return null;
    const found = visitPage(db);
    if (found === undefined) return null;
    if (found !== null) return found;
  }
  return null;
}

function visitPage(db: DatabasePages): number | null | undefined {
  const page = db.stack.pop();
  if (page === undefined || page < 1 || page >= db.seen.length)
    return undefined;
  if (db.seen[page] === 1) return null;
  db.seen[page] = 1;
  const start = (page - 1) * db.size;
  const header = page === 1 ? start + 100 : start;
  const type = db.bytes[header];
  const cells = readU16(db.bytes, header + 3);
  if (type === INTERIOR_TABLE) return pushInterior(db, start, header, cells);
  if (type !== LEAF_TABLE) return undefined;
  return leafSpacesRoot(db, start, header, cells);
}

function pushInterior(
  db: DatabasePages,
  start: number,
  header: number,
  cells: number
): number | null | undefined {
  if (header + 12 + cells * 2 > db.bytes.length) return undefined;
  db.stack.push(readU32(db.bytes, header + 8));
  for (let index = 0; index < cells; index += 1) {
    const pointer = readU16(db.bytes, header + 12 + index * 2);
    const minimum = start === 0 ? 100 : 12;
    if (pointer < minimum || pointer + 4 > db.usable) return undefined;
    db.stack.push(readU32(db.bytes, start + pointer));
  }
  return null;
}

function leafSpacesRoot(
  db: DatabasePages,
  start: number,
  header: number,
  cells: number
): number | null | undefined {
  let root: number | null = null;
  for (let index = 0; index < cells; index += 1) {
    const pointer = readU16(db.bytes, header + 8 + index * 2);
    const hit = spacesRootAt(db, start, pointer);
    if (hit === undefined) return undefined;
    if (hit !== null) root = hit;
  }
  return root;
}

function spacesRootAt(
  db: DatabasePages,
  start: number,
  pointer: number
): number | null | undefined {
  const minimum = start === 0 ? 100 : 8;
  if (pointer < minimum || pointer >= db.usable) return undefined;
  const offset = start + pointer;
  const limit = start + db.usable;
  const payload = readVarint(db.bytes, offset, limit);
  if (payload === null) return undefined;
  const rowid = readVarint(db.bytes, payload.next, limit);
  if (rowid === null) return undefined;
  const local = localPayload(payload.value, db.usable);
  if (local === null || rowid.next + local > limit) return undefined;
  return spacesRootFromRecord(db.bytes, rowid.next, rowid.next + local);
}

function spacesRootFromRecord(
  bytes: Uint8Array,
  offset: number,
  end: number
): number | null | undefined {
  const header = readVarint(bytes, offset, end);
  if (header === null || header.value < 1) return undefined;
  const headerEnd = offset + header.value;
  if (headerEnd > end) return undefined;
  const types = serialTypes(bytes, header.next, headerEnd);
  if (types === null || types.length < 4) return undefined;
  return spacesRootFromColumns(bytes, headerEnd, end, types);
}

function spacesRootFromColumns(
  bytes: Uint8Array,
  offset: number,
  end: number,
  types: readonly number[]
): number | null | undefined {
  const columns = readSpacesColumns(bytes, offset, end, types);
  if (columns === null) return undefined;
  if (!columns.match) return null;
  return columns.root;
}

function serialAt(types: readonly number[], index: number): number {
  return types[index] ?? 0;
}

function columnsMatch(
  kind: { readonly match: boolean },
  name: { readonly match: boolean }
): boolean {
  return kind.match && name.match;
}

function readSpacesColumns(
  bytes: Uint8Array,
  offset: number,
  end: number,
  types: readonly number[]
): { readonly match: boolean; readonly root: number | null } | null {
  const kind = nextText(
    { bytes, end, expected: TABLE },
    offset,
    serialAt(types, 0)
  );
  if (kind === null) return null;
  const name = nextText(
    { bytes, end, expected: SPACES },
    kind.next,
    serialAt(types, 1)
  );
  if (name === null) return null;
  const table = nextText(
    { bytes, end, expected: null },
    name.next,
    serialAt(types, 2)
  );
  if (table === null) return null;
  const root = placed(table.next, end, serialAt(types, 3));
  if (root === null) return null;
  return {
    match: columnsMatch(kind, name),
    root: readInteger(bytes, root.offset, serialAt(types, 3), root.width),
  };
}

function serialTypes(
  bytes: Uint8Array,
  offset: number,
  end: number
): number[] | null {
  const types: number[] = [];
  let cursor = offset;
  for (let index = 0; index < 12; index += 1) {
    if (cursor >= end) return types;
    const serial = readVarint(bytes, cursor, end);
    if (serial === null) return null;
    types.push(serial.value);
    cursor = serial.next;
  }
  return null;
}

type TextSpot = {
  readonly bytes: Uint8Array;
  readonly end: number;
  readonly expected: readonly number[] | null;
};

function nextText(
  spot: TextSpot,
  offset: number,
  serial: number
): { readonly next: number; readonly match: boolean } | null {
  const placedSpot = placed(offset, spot.end, serial);
  if (placedSpot === null) return null;
  return {
    next: placedSpot.next,
    match: textMatches(spot, placedSpot.offset, serial, placedSpot.width),
  };
}

function textMatches(
  spot: TextSpot,
  offset: number,
  serial: number,
  width: number
): boolean {
  const expected = spot.expected;
  if (expected === null) return true;
  if (serial < 13 || serial % 2 === 0 || width !== expected.length)
    return false;
  return sameBytes(spot.bytes, offset, expected);
}

function placed(
  offset: number,
  end: number,
  serial: number
): {
  readonly offset: number;
  readonly next: number;
  readonly width: number;
} | null {
  const width = serialWidth(serial);
  if (width === null || offset + width > end) return null;
  return { offset, next: offset + width, width };
}

function spacesLeafEmpty(
  bytes: Uint8Array,
  root: number,
  size: number
): boolean | null {
  if (root < 2 || root * size > bytes.length) return null;
  const start = (root - 1) * size;
  if (bytes[start] !== LEAF_TABLE) return null;
  return readU16(bytes, start + 3) === 0;
}

function localPayload(payload: number, usable: number): number | null {
  const maxLocal = usable - 35;
  if (payload <= maxLocal) return payload;
  const minLocal = Math.floor(((usable - 12) * 32) / 255) - 23;
  const surplus = usable - 4;
  if (minLocal < 0 || surplus <= 0) return null;
  const candidate = minLocal + ((payload - minLocal) % surplus);
  return candidate <= maxLocal ? candidate : minLocal;
}

function readInteger(
  bytes: Uint8Array,
  offset: number,
  serial: number,
  width: number
): number | null {
  if (serial === 8) return 0;
  if (serial === 9) return 1;
  if (serial < 1 || serial > 6) return null;
  let value = 0;
  for (let index = 0; index < width; index += 1) {
    value = value * 256 + (bytes[offset + index] ?? 0);
  }
  return value > 0 ? value : null;
}

const FIXED_WIDTHS = [0, 1, 2, 3, 4, 6, 8, 8, 0, 0] as const;

function serialWidth(serial: number): number | null {
  if (serial < FIXED_WIDTHS.length) return FIXED_WIDTHS[serial] ?? null;
  if (serial === 10 || serial === 11) return null;
  if (serial % 2 === 0) return (serial - 12) / 2;
  return (serial - 13) / 2;
}

function readVarint(
  bytes: Uint8Array,
  offset: number,
  end: number
): { readonly value: number; readonly next: number } | null {
  let value = 0;
  const last = Math.min(end, offset + 9);
  for (let cursor = offset; cursor < last; cursor += 1) {
    const byte = bytes[cursor] ?? 0;
    if (cursor - offset === 8)
      return { value: value * 256 + byte, next: cursor + 1 };
    value = value * 128 + (byte & 0x7f);
    if (value > 1_000_000_000) return null;
    if ((byte & 0x80) === 0) return { value, next: cursor + 1 };
  }
  return null;
}

function sameBytes(
  bytes: Uint8Array,
  offset: number,
  expected: readonly number[]
): boolean {
  for (let index = 0; index < expected.length; index += 1) {
    if ((bytes[offset + index] ?? -1) !== expected[index]) return false;
  }
  return true;
}

function readU16(bytes: Uint8Array, offset: number): number {
  return ((bytes[offset] ?? 0) << 8) | (bytes[offset + 1] ?? 0);
}

function readU32(bytes: Uint8Array, offset: number): number {
  return (
    (bytes[offset] ?? 0) * 16_777_216 +
    ((bytes[offset + 1] ?? 0) << 16) +
    ((bytes[offset + 2] ?? 0) << 8) +
    (bytes[offset + 3] ?? 0)
  );
}
