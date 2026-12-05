const MAX_EQUALITY_STEPS = 2 ** 26;

type PendingPair = readonly [unknown, unknown];

export function plainDeepEqual(a: unknown, b: unknown): boolean {
  const pending: PendingPair[] = [[a, b]];
  for (let step = 0; step < MAX_EQUALITY_STEPS; step++) {
    const pair = pending.pop();
    if (pair === undefined) return true;
    if (!comparePair(pair[0], pair[1], pending)) return false;
  }
  throw new RangeError(
    `deep equality needs more than ${MAX_EQUALITY_STEPS} steps`
  );
}

function comparePair(a: unknown, b: unknown, pending: PendingPair[]): boolean {
  if (a === b) return true;
  if (
    typeof a !== 'object' ||
    typeof b !== 'object' ||
    a === null ||
    b === null
  ) {
    return false;
  }
  if (Array.isArray(a) && Array.isArray(b))
    return queueArrayPairs(a, b, pending);
  if (Array.isArray(a) || Array.isArray(b)) return false;
  return queueRecordPairs(a, b, pending);
}

function queueArrayPairs(
  a: readonly unknown[],
  b: readonly unknown[],
  pending: PendingPair[]
): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) pending.push([a[i], b[i]]);
  return true;
}

function queueRecordPairs(
  a: object,
  b: object,
  pending: PendingPair[]
): boolean {
  const keys = Object.keys(a);
  if (keys.length !== Object.keys(b).length) return false;
  for (const key of keys) {
    if (!Object.hasOwn(b, key)) return false;
    pending.push([Reflect.get(a, key), Reflect.get(b, key)]);
  }
  return true;
}
