export type RandomUnit = () => number;

export function shuffle<T>(items: readonly T[], random: RandomUnit): T[] {
  let out = copyOf(items);
  for (let index = out.length - 1; index > 0; index -= 1) {
    const pick = indexIn(index, random());
    out = swapped(out, index, pick);
  }
  return out;
}

function copyOf<T>(items: readonly T[]): T[] {
  const out: T[] = [];
  for (const item of items) out.push(item);
  return out;
}

function indexIn(last: number, unit: number): number {
  const raw = Math.floor(unit * (last + 1));
  if (raw < 0) return 0;
  if (raw > last) return last;
  return raw;
}

function swapped<T>(items: readonly T[], left: number, right: number): T[] {
  const out: T[] = [];
  for (let index = 0; index < items.length; index += 1) {
    out.push(at(items, sourceIndex(index, left, right)));
  }
  return out;
}

function sourceIndex(index: number, left: number, right: number): number {
  if (index === left) return right;
  if (index === right) return left;
  return index;
}

function at<T>(items: readonly T[], index: number): T {
  const item = items[index];
  if (item !== undefined) return item;
  if (occupied(items, index)) return item as T;
  throw new Error(`shuffle index ${index} is outside the list`);
}

function occupied(items: readonly unknown[], index: number): boolean {
  return Object.prototype.hasOwnProperty.call(items, index);
}
