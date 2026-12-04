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
