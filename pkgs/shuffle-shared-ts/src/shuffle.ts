/** Draws a uniform integer in `[0, exclusive)`. */
export type RandomSource = (exclusive: number) => number;

/**
 * Fisher–Yates shuffle. `random` supplies every index. The input list is not
 * mutated. An empty list returns an empty list and does not call `random`.
 * The same list and the same sequence of draws always return the same result.
 */
export function shuffle<T>(
  items: readonly T[],
  random: RandomSource
): readonly T[] {
  const out: T[] = [];
  for (const item of items) out.push(item);
  for (let i = out.length - 1; i > 0; i -= 1) {
    swapAt(out, i, drawIndex(random, i + 1));
  }
  return out;
}

function drawIndex(random: RandomSource, exclusive: number): number {
  const index = random(exclusive);
  if (!Number.isInteger(index) || index < 0 || index >= exclusive) {
    throw new Error(
      `shuffle random source must return an integer in [0, ${exclusive})`
    );
  }
  return index;
}

function swapAt<T>(items: T[], i: number, j: number): void {
  const left = items[i];
  const right = items[j];
  if (left === undefined || right === undefined) {
    throw new Error('shuffle index out of range');
  }
  items[i] = right;
  items[j] = left;
}
