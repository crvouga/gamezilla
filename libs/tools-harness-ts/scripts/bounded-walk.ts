import ts from 'typescript';

export const WALK_LIMIT = 1_000_000;

export type Expansion<Item, Result> = {
  readonly result: Result | null;
  readonly children?: readonly Item[];
};

function exceeded(what: string): never {
  throw new RangeError(
    `${what} did not finish within ${String(WALK_LIMIT)} steps`
  );
}

function pushInOrder<Item>(stack: Item[], items: readonly Item[]): void {
  for (const item of [...items].reverse()) stack.push(item);
}

export function boundedTreeWalk<Item>(
  roots: readonly Item[],
  children: (item: Item) => readonly Item[],
  visit: (item: Item) => void
): void {
  const pending = [...roots].reverse();
  for (let steps = 0; steps < WALK_LIMIT; steps++) {
    const item = pending.pop();
    if (item === undefined) return;
    visit(item);
    pushInOrder(pending, children(item));
  }
  if (pending.length > 0) exceeded('tree walk');
}

export function firstResult<Item, Result>(
  roots: readonly Item[],
  expand: (item: Item) => Expansion<Item, Result>
): Result | null {
  const pending = [...roots].reverse();
  for (let steps = 0; steps < WALK_LIMIT; steps++) {
    const item = pending.pop();
    if (item === undefined) return null;
    const { result, children = [] } = expand(item);
    if (result !== null) return result;
    pushInOrder(pending, children);
  }
  if (pending.length > 0) exceeded('first-result search');
  return null;
}

export function unwindBounded<Item>(
  start: Item,
  next: (item: Item) => Item | undefined
): Item {
  let current = start;
  for (let steps = 0; steps < WALK_LIMIT; steps++) {
    const following = next(current);
    if (following === undefined) return current;
    current = following;
  }
  return exceeded('unwinding');
}

export function syntaxChildren(node: ts.Node): readonly ts.Node[] {
  const children: ts.Node[] = [];
  ts.forEachChild(node, (child) => {
    children.push(child);
  });
  return children;
}

export function walkSyntax(
  root: ts.Node,
  visit: (node: ts.Node) => void
): void {
  boundedTreeWalk([root], syntaxChildren, visit);
}
