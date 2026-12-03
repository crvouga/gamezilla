export type ShuffleRandom = () => number;

export function shuffle<T>(
  items: readonly T[],
  random: ShuffleRandom
): readonly T[] {
  const out = items.slice();
  for (let index = out.length - 1; index > 0; index -= 1) {
    const swapWith = indexInSpan(index + 1, random);
    const later = readAt(out, index);
    const earlier = readAt(out, swapWith);
    out[index] = earlier;
    out[swapWith] = later;
  }
  return out;
}

function indexInSpan(span: number, random: ShuffleRandom): number {
  const drawn = Math.floor(random() * span);
  if (!Number.isInteger(drawn) || drawn < 0 || drawn >= span) {
    throw new Error('shuffle random source must return a number in [0, 1)');
  }
  return drawn;
}

function readAt<T>(items: readonly T[], index: number): T {
  if (!Number.isInteger(index) || index < 0 || index >= items.length) {
    throw new Error('shuffle index out of range');
  }
  return items[index] as T;
}
