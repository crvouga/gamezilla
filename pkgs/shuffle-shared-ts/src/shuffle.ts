/** Returns a number in the half-open interval [0, 1). */
export type RandomSource = () => number;

/**
 * Fisher–Yates shuffle. Returns a new list and does not mutate `items`.
 * `random` is the only source of randomness, so the same list and the same
 * sequence of draws always return the same result.
 */
export function shuffle<T>(
  items: readonly T[],
  random: RandomSource
): readonly T[] {
  const out = items.slice();
  for (let i = out.length - 1; i > 0; i -= 1) {
    swap(out, i, drawIndex(random, i + 1));
  }
  return out;
}

function drawIndex(random: RandomSource, exclusiveUpper: number): number {
  const scaled = Math.floor(random() * exclusiveUpper);
  if (!Number.isInteger(scaled) || scaled < 0 || scaled >= exclusiveUpper) {
    throw new Error('random source must return a number in [0, 1)');
  }
  return scaled;
}

function swap<T>(out: T[], leftIndex: number, rightIndex: number): void {
  const left = readAt(out, leftIndex);
  const right = readAt(out, rightIndex);
  out[leftIndex] = right;
  out[rightIndex] = left;
}

function readAt<T>(out: readonly T[], index: number): T {
  if (index < 0 || index >= out.length) {
    throw new Error('shuffle index out of range');
  }
  return out[index] as T;
}
