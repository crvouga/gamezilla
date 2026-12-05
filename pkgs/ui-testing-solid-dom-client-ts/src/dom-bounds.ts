export const MAX_DOM_WALK_STEPS = 100_000;

export const MAX_DOM_DEPTH = 10_000;

export function drainBounded<T>(
  roots: readonly T[],
  expand: (item: T) => readonly T[],
  limit = MAX_DOM_WALK_STEPS
): void {
  const pending = [...roots].reverse();
  for (let step = 0; step < limit && pending.length > 0; step++) {
    const item = pending.pop();
    if (item === undefined) return;
    pending.push(...[...expand(item)].reverse());
  }
  if (pending.length > 0) {
    throw new RangeError(`solid-dom: DOM walk exceeded ${limit} nodes`);
  }
}

export function ancestorChain(
  start: Element,
  stop: Element | null = null
): Element[] {
  const chain: Element[] = [];
  let current: Element | null = start;
  for (
    let depth = 0;
    depth < MAX_DOM_DEPTH && current !== null && current !== stop;
    depth++
  ) {
    chain.push(current);
    current = current.parentElement;
  }
  if (current !== null && current !== stop) {
    throw new RangeError(
      `solid-dom: element is nested deeper than ${MAX_DOM_DEPTH} ancestors`
    );
  }
  return chain;
}
