// Pre-order walk over a tree with an explicit stack instead of recursion.
// The walk stops with an error if it would visit more than MAX_WALK_NODES
// nodes, so every traversal has a stated bound.

const MAX_WALK_NODES = 10_000_000;

export function walkPreorder<Item>(
  roots: readonly Item[],
  children: (item: Item) => readonly Item[],
  visit: (item: Item) => void
): void {
  const pending: Item[] = [...roots].reverse();
  for (let visited = 0; visited < MAX_WALK_NODES; visited++) {
    const next = pending.pop();
    if (next === undefined) return;
    visit(next);
    for (const child of [...children(next)].reverse()) pending.push(child);
  }
  if (pending.length > 0)
    throw new Error(`tree walk exceeds ${MAX_WALK_NODES} nodes`);
}
