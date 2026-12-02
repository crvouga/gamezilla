/** The most nodes one walk over a document may visit; a larger tree fails loudly. */
export const DOM_WALK_LIMIT = 100_000;

export function isElementNode(node: Node): node is Element {
  return node.nodeType === node.ELEMENT_NODE;
}

/** Strict ancestors of `element`, nearest first. */
export function ancestorsOf(element: Element): Element[] {
  const chain: Element[] = [];
  let current = element.parentElement;
  for (let depth = 0; current !== null && depth < DOM_WALK_LIMIT; depth++) {
    chain.push(current);
    current = current.parentElement;
  }
  if (current !== null) {
    throw new RangeError(`ancestor chain exceeds ${DOM_WALK_LIMIT} elements`);
  }
  return chain;
}

/**
 * Depth-first, pre-order visit of a forest described by `children`. The
 * explicit stack replaces recursion; the loop is bounded by DOM_WALK_LIMIT.
 */
export function visitTree<Item>(
  roots: readonly Item[],
  children: (item: Item) => readonly Item[],
  visit: (item: Item) => void
): void {
  const pending: Item[] = [...roots].reverse();
  for (
    let visited = 0;
    pending.length > 0 && visited < DOM_WALK_LIMIT;
    visited++
  ) {
    const next = pending.pop();
    if (next === undefined) {
      throw new Error('expected a pending tree node to be present');
    }
    visit(next);
    pending.push(...[...children(next)].reverse());
  }
  if (pending.length > 0) {
    throw new RangeError(`tree walk exceeds ${DOM_WALK_LIMIT} nodes`);
  }
}
