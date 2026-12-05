import ts from 'typescript';

const MAX_WALK_STEPS = 1_000_000;

export function walkBounded<Item>(
  roots: readonly Item[],
  expand: (item: Item) => readonly Item[],
  visit: (item: Item) => void,
  limit = MAX_WALK_STEPS
): void {
  const pending: Item[] = [...roots].reverse();
  for (let step = 0; step < limit; step++) {
    const item = pending.pop();
    if (item === undefined) return;
    visit(item);
    for (const child of [...expand(item)].reverse()) pending.push(child);
  }
  if (pending.length > 0) throw new RangeError(`walk exceeds ${limit} steps`);
}

function childNodes(node: ts.Node): ts.Node[] {
  const out: ts.Node[] = [];
  ts.forEachChild(node, (child) => {
    out.push(child);
  });
  return out;
}

export function walkSyntax(
  root: ts.Node,
  visit: (node: ts.Node) => void
): void {
  walkBounded([root], childNodes, visit);
}
