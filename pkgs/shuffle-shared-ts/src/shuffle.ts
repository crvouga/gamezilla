/** Returns a number in the half-open interval [0, 1). */
export type RandomSource = () => number;

/**
 * Fisher–Yates shuffle. `random` is the only source of randomness.
 * The input list is not mutated.
 */
export function shuffle<T>(
  items: readonly T[],
  random: RandomSource
): readonly T[] {
  if (items.length === 0) return [];
  const out = items.slice();
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = indexFromRandom(random(), i + 1);
    swap(out, i, j);
  }
  return out;
}

function indexFromRandom(sample: number, length: number): number {
  const scaled = Math.floor(sample * length);
  if (scaled < 0) return 0;
  if (scaled >= length) return length - 1;
  return scaled;
}

function swap<T>(items: T[], left: number, right: number): void {
  const a = readAt(items, left);
  const b = readAt(items, right);
  items[left] = b;
  items[right] = a;
}

function readAt<T>(items: readonly T[], index: number): T {
  if (index < 0 || index >= items.length) {
    throw new Error('shuffle index out of range');
  }
  const value = items[index];
  if (value === undefined && !Object.hasOwn(items, index)) {
    throw new Error('shuffle index out of range');
  }
  return value as T;
}
