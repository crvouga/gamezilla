const NORMALIZE_STEP_LIMIT = 10_000_000;

type NormalizeTask = {
  readonly source: unknown;
  readonly place: (value: unknown) => void;
};

export function bigintToJsonSafe(value: bigint): number | string {
  const text = value.toString();
  const asNumber = +text;
  if (Number.isSafeInteger(asNumber) && String(asNumber) === text) {
    return asNumber;
  }
  return text;
}

export function normalizePgInt8Value(value: unknown): unknown {
  let result: unknown;
  const pending: NormalizeTask[] = [
    {
      source: value,
      place: (normalized) => {
        result = normalized;
      },
    },
  ];
  for (let step = 0; step < NORMALIZE_STEP_LIMIT; step++) {
    const task = pending.pop();
    if (task === undefined) return result;
    pushReversed(pending, expandNormalizeTask(task));
  }
  if (pending.length === 0) return result;
  throw new RangeError(
    `normalizePgInt8Value needs more than ${NORMALIZE_STEP_LIMIT} steps`
  );
}

export function normalizePgInt8Rows<T extends Record<string, unknown>>(
  rows: readonly T[]
): T[] {
  return rows.map((row) => normalizePgInt8Row(row));
}

function normalizePgInt8Row<T extends Record<string, unknown>>(row: T): T {
  if (!isPlainObject(row)) return row;
  const overrides: Record<string, unknown> = {};
  for (const [key, nested] of Object.entries(row)) {
    overrides[key] = normalizePgInt8Value(nested);
  }
  return { ...row, ...overrides };
}

function pushReversed(
  pending: NormalizeTask[],
  tasks: readonly NormalizeTask[]
): void {
  for (let index = tasks.length - 1; index >= 0; index--) {
    const task = tasks[index];
    if (task !== undefined) pending.push(task);
  }
}

function expandNormalizeTask(task: NormalizeTask): readonly NormalizeTask[] {
  const { source, place } = task;
  if (typeof source === 'bigint') {
    place(bigintToJsonSafe(source));
    return [];
  }
  if (Array.isArray(source)) return expandArray(source, place);
  if (isPlainObject(source)) return expandObject(source, place);
  place(source);
  return [];
}

function expandArray(
  source: readonly unknown[],
  place: (value: unknown) => void
): NormalizeTask[] {
  const out = new Array<unknown>(source.length);
  place(out);
  const tasks: NormalizeTask[] = [];
  source.forEach((item, index) => {
    tasks.push({
      source: item,
      place: (value) => {
        out[index] = value;
      },
    });
  });
  return tasks;
}

function expandObject(
  source: Record<string, unknown>,
  place: (value: unknown) => void
): NormalizeTask[] {
  const out: Record<string, unknown> = {};
  place(out);
  return Object.entries(source).map(([key, nested]) => ({
    source: nested,
    place: (value: unknown) => {
      out[key] = value;
    },
  }));
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object') return false;
  if (Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}
