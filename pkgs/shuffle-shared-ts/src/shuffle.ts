/** Draws an integer in the half-open range `[0, exclusiveUpper)`. */
export type ShuffleRandom = {
  readonly int: (exclusiveUpper: number) => number;
};

/** Fisher–Yates shuffle. Does not mutate `items`. */
export function shuffle<T>(items: readonly T[], random: ShuffleRandom): T[] {
  const out = items.slice();
  for (let i = out.length - 1; i > 0; i -= 1) {
    swapWith(out, random.int(i + 1), i);
  }
  return out;
}

function swapWith<T>(items: T[], from: number, to: number): void {
  if (!Number.isInteger(from) || from < 0 || from > to) {
    throw new Error(
      'shuffle: random source must return an integer in [0, exclusiveUpper)'
    );
  }
  if (from === to) return;
  const moved = items.splice(from, 1);
  items.splice(to, 0, ...moved);
}
