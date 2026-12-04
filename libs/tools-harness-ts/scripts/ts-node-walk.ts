import ts from 'typescript';

const MAX_VISITED_NODES = 1_000_000;

function childrenOf(node: ts.Node): ts.Node[] {
  const children: ts.Node[] = [];
  ts.forEachChild(node, (child) => {
    children.push(child);
  });
  return children;
}

export function forEachNode(
  root: ts.Node,
  visit: (node: ts.Node) => void
): void {
  const pending: ts.Node[] = [root];
  for (let visited = 0; visited < MAX_VISITED_NODES; visited += 1) {
    const node = pending.pop();
    if (node === undefined) return;
    visit(node);
    pending.push(...childrenOf(node).reverse());
  }
  if (pending.length > 0) {
    throw new RangeError(
      `forEachNode stopped after ${MAX_VISITED_NODES} nodes with work left`
    );
  }
}
