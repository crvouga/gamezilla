function pickIndex(span: number, random: () => number): number {
  const scaled = Math.floor(random() * span);
  if (scaled < 0) return 0;
  if (scaled >= span) return span - 1;
  return scaled;
}

function swap(order: readonly number[], left: number, right: number): number[] {
  return order.map((value, index) => {
    if (index === left) return order[right] ?? value;
    if (index === right) return order[left] ?? value;
    return value;
  });
}

function placed<T>(items: readonly T[], order: readonly number[]): T[] {
  const indexed = items.map((item, index) => ({ item, index }));
  return order.flatMap((index) => {
    const found = indexed.find((entry) => entry.index === index);
    return found === undefined ? [] : [found.item];
  });
}

export function shuffle<T>(
  items: readonly T[],
  random: () => number
): readonly T[] {
  if (items.length < 2) return items.slice();
  let order = items.map((_, index) => index);
  for (let index = order.length - 1; index > 0; index -= 1) {
    order = swap(order, index, pickIndex(index + 1, random));
  }
  return placed(items, order);
}
