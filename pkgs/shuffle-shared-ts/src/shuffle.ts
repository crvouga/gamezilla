/** Uniform draw in [0, 1). Values outside that range are clamped. */
export type RandomSource = () => number;

export function shuffle<T>(items: readonly T[], random: RandomSource): T[] {
  const order = items.map((_, index) => index);
  for (let i = order.length - 1; i > 0; i -= 1) {
    swap(order, i, indexBelow(i, random()));
  }
  return order.map((position) => read(items, position));
}

function indexBelow(last: number, draw: number): number {
  const span = last + 1;
  const scaled = Number.isFinite(draw) ? draw * span : 0;
  const raw = Math.floor(scaled);
  if (raw < 0) return 0;
  if (raw > last) return last;
  return raw;
}

function swap(order: number[], i: number, j: number): void {
  const left = order.at(i);
  const right = order.at(j);
  if (left === undefined || right === undefined) return;
  order[i] = right;
  order[j] = left;
}

function read<T>(items: readonly T[], index: number): T {
  const value = items.at(index);
  if (value !== undefined) return value;
  if (Object.hasOwn(items, index)) return undefined as T;
  throw new Error(`shuffle index ${index} is outside the list`);
}
