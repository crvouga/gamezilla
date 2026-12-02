/**
 * Visits every node reachable from `roots` depth-first, pre-order, without
 * recursion. `step` visits one node and returns its children; they are visited
 * next, in the order returned, before the node's later siblings, which is the
 * order a recursive walk would produce.
 *
 * Children are spliced in right after their parent in `pending`, so the
 * for...of loop over `pending` is the explicit stack. `step` must return no
 * children for a node it has already seen, or a cyclic graph never finishes.
 */
export function walkDepthFirst<Node>(
  roots: readonly Node[],
  step: (node: Node) => readonly Node[]
): void {
  const pending = [...roots];
  let position = 0;
  for (const node of pending) {
    pending.splice(position + 1, 0, ...step(node));
    position += 1;
  }
}
