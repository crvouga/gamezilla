// Each pair popped from `work` is compared once (see `markSeen`), so the walk
// is finite; the step limit makes that bound mechanically visible and reports
// a comparison too large to finish instead of looping without end.
const STEP_LIMIT = Number.MAX_SAFE_INTEGER;

export function isEqual(a: unknown, b: unknown): boolean {
  const work: unknown[] = [a, b];
  const seen = new Map<object, WeakSet<object>>();

  for (let step = 0; step < STEP_LIMIT && work.length > 0; step++) {
    const y = work.pop();
    const x = work.pop();
    if (Object.is(x, y)) continue;
    if (!isNonNullObject(x) || !isNonNullObject(y)) return false;
    if (!markSeen(x, y, seen)) continue;
    if (!compareObjectPair(x, y, work)) return false;
  }

  if (work.length > 0) {
    throw new RangeError(`isEqual: comparison exceeded ${STEP_LIMIT} steps`);
  }
  return true;
}

function isNonNullObject(x: unknown): x is object {
  return typeof x === 'object' && x !== null;
}

function markSeen(
  x: object,
  y: object,
  seen: Map<object, WeakSet<object>>
): boolean {
  const bucket = seen.get(x);
  if (bucket !== undefined) {
    if (bucket.has(y)) return false;
    bucket.add(y);
    return true;
  }
  const bucketForX = new WeakSet<object>();
  bucketForX.add(y);
  seen.set(x, bucketForX);
  return true;
}

function compareObjectPair(x: object, y: object, work: unknown[]): boolean {
  const xIsArray = Array.isArray(x);
  const yIsArray = Array.isArray(y);
  if (xIsArray || yIsArray) {
    return Array.isArray(x) && Array.isArray(y) && compareArrays(x, y, work);
  }

  const builtin = compareBuiltinPair(x, y, work);
  if (builtin !== null) return builtin;

  if (!isPlainObject(x) || !isPlainObject(y)) return false;
  return comparePlainObjects(x, y, work);
}

type BuiltinComparator = {
  matches: (v: object) => boolean;
  compare: (x: object, y: object, work: unknown[]) => boolean;
};

const BUILTIN_COMPARATORS: readonly BuiltinComparator[] = [
  {
    matches: (v) => v instanceof Date,
    compare: (x, y) =>
      x instanceof Date && y instanceof Date && compareDates(x, y),
  },
  {
    matches: (v) => v instanceof RegExp,
    compare: (x, y) =>
      x instanceof RegExp && y instanceof RegExp && compareRegExps(x, y),
  },
  {
    matches: (v) => v instanceof Map,
    compare: (x, y, work) =>
      x instanceof Map && y instanceof Map && compareMaps(x, y, work),
  },
  {
    matches: (v) => v instanceof Set,
    compare: (x, y) =>
      x instanceof Set && y instanceof Set && compareSets(x, y),
  },
];

function compareBuiltinPair(
  x: object,
  y: object,
  work: unknown[]
): boolean | null {
  for (const c of BUILTIN_COMPARATORS) {
    if (c.matches(x) || c.matches(y)) return c.compare(x, y, work);
  }
  return null;
}

function compareArrays(x: unknown[], y: unknown[], work: unknown[]): boolean {
  const len = x.length;
  if (len !== y.length) return false;
  for (let i = 0; i < len; i++) {
    work.push(x[i], y[i]);
  }
  return true;
}

function compareDates(x: Date, y: Date): boolean {
  return x.getTime() === y.getTime();
}

function compareRegExps(x: RegExp, y: RegExp): boolean {
  return x.source === y.source && x.flags === y.flags;
}

function compareMaps(
  x: Map<unknown, unknown>,
  y: Map<unknown, unknown>,
  work: unknown[]
): boolean {
  if (x.size !== y.size) return false;
  for (const [k, vx] of x) {
    if (!y.has(k)) return false;
    work.push(vx, y.get(k));
  }
  return true;
}

function compareSets(x: Set<unknown>, y: Set<unknown>): boolean {
  if (x.size !== y.size) return false;
  const matched = new Set<unknown>();
  for (const vx of x) {
    if (!claimEqualMember(vx, y, matched)) return false;
  }
  return true;
}

function claimEqualMember(
  vx: unknown,
  y: Set<unknown>,
  matched: Set<unknown>
): boolean {
  for (const vy of y) {
    if (matched.has(vy) || !isEqual(vx, vy)) continue;
    matched.add(vy);
    return true;
  }
  return false;
}

function comparePlainObjects(
  x: Record<string, unknown>,
  y: Record<string, unknown>,
  work: unknown[]
): boolean {
  const keysX = Object.keys(x);
  const keysY = Object.keys(y);
  if (keysX.length !== keysY.length) return false;
  const keySetY = new Set(keysY);
  for (const key of keysX) {
    if (!keySetY.has(key)) return false;
  }
  for (const key of keysX) {
    work.push(x[key], y[key]);
  }
  return true;
}

function isPlainObject(x: unknown): x is Record<string, unknown> {
  if (x === null || typeof x !== 'object') return false;
  if (Array.isArray(x)) return false;
  const proto = Object.getPrototypeOf(x);
  return proto === Object.prototype || proto === null;
}
