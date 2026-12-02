import { present } from '@pkgs/assert-root-shared-ts/present';
import type { Value } from '@pkgs/sql-root-shared-ts/sql';
import type { SqlDumpValue } from './types';

// Upper bound on the nodes one cell may expand into, so a cyclic value fails
// with an explicit error instead of growing the work stack forever.
const MAX_CELL_NODES = 1_000_000;

type EncodeTask = {
  readonly input: unknown;
  readonly store: (encoded: SqlDumpValue) => void;
};

function encodeBytes(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(present(bytes[i], 'value[i]'));
  }
  return btoa(binary);
}

function encodePrimitive(value: unknown): SqlDumpValue {
  if (value === null || value === undefined) return null;
  if (typeof value === 'boolean' || typeof value === 'string') return value;
  if (typeof value === 'number')
    return Number.isFinite(value) ? value : String(value);
  if (typeof value === 'bigint') return value.toString();
  return String(value);
}

function encodeLeaf(value: unknown): SqlDumpValue {
  if (value instanceof Date) return value.toISOString();
  if (value instanceof Uint8Array) return encodeBytes(value);
  return encodePrimitive(value);
}

function isNested(value: unknown): value is object {
  return (
    typeof value === 'object' &&
    value !== null &&
    !(value instanceof Date) &&
    !(value instanceof Uint8Array)
  );
}

// Containers are created at once with their keys in order; each child fills
// its own slot when its task is popped, so no recursion is needed.
function expandArray(
  input: readonly unknown[],
  store: (encoded: SqlDumpValue) => void,
  pending: EncodeTask[]
): void {
  const out: SqlDumpValue[] = new Array<SqlDumpValue>(input.length).fill(null);
  store(out);
  input.forEach((item, index) => {
    pending.push({
      input: item,
      store: (encoded) => {
        out[index] = encoded;
      },
    });
  });
}

function expandRecord(
  input: object,
  store: (encoded: SqlDumpValue) => void,
  pending: EncodeTask[]
): void {
  const out: Record<string, SqlDumpValue> = {};
  store(out);
  const entries: [string, unknown][] = Object.entries(input);
  for (const [key, entry] of entries) {
    out[key] = null;
    pending.push({
      input: entry,
      store: (encoded) => {
        out[key] = encoded;
      },
    });
  }
}

function expandTask(task: EncodeTask, pending: EncodeTask[]): void {
  const { input, store } = task;
  if (!isNested(input)) {
    store(encodeLeaf(input));
    return;
  }
  if (Array.isArray(input)) expandArray(input, store, pending);
  else expandRecord(input, store, pending);
}

export function encodeSqlDumpCell(value: unknown): SqlDumpValue {
  const root: { encoded: SqlDumpValue } = { encoded: null };
  const pending: EncodeTask[] = [
    {
      input: value,
      store: (encoded) => {
        root.encoded = encoded;
      },
    },
  ];
  for (
    let steps = 0;
    steps < MAX_CELL_NODES && pending.length > 0;
    steps += 1
  ) {
    const task = pending.pop();
    if (task !== undefined) expandTask(task, pending);
  }
  if (pending.length > 0)
    throw new RangeError(
      `encodeSqlDumpCell: cell exceeds ${MAX_CELL_NODES} nodes`
    );
  return root.encoded;
}

// Narrows a dumped cell to a bind value for the driver. Containers are copied
// so the mutable bind types fit; the runtime values are the same.
export function toBindValue(value: SqlDumpValue | undefined): Value {
  if (typeof value !== 'object') return value;
  if (value === null) return null;
  if (Array.isArray(value)) return [...value];
  return Object.fromEntries(Object.entries(value));
}

export function rowToDumpValues(
  columns: readonly string[],
  row: Record<string, unknown>
): readonly SqlDumpValue[] {
  return columns.map((col) => encodeSqlDumpCell(row[col]));
}
