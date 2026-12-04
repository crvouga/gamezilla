import { present } from '@pkgs/assert-root-shared-ts/present';

const MAX_VISITS = Number.MAX_SAFE_INTEGER;

export function walkPreorder<Item>(
  roots: readonly Item[],
  children: (item: Item) => readonly Item[],
  visit: (item: Item) => boolean
): void {
  const pending: Item[] = [...roots].reverse();
  for (let visited = 0; visited < MAX_VISITS && pending.length > 0; visited++) {
    const next = pending.pop();
    if (next === undefined) return;
    if (!visit(next)) continue;
    for (const child of [...children(next)].reverse()) pending.push(child);
  }
}

export function preorder<Item>(
  roots: readonly Item[],
  children: (item: Item) => readonly Item[]
): Item[] {
  const out: Item[] = [];
  walkPreorder(roots, children, (item) => {
    out.push(item);
    return true;
  });
  return out;
}

export function postorder<Item>(
  roots: readonly Item[],
  children: (item: Item) => readonly Item[]
): Item[] {
  return preorder(roots, (item) => [...children(item)].reverse()).reverse();
}

type Boxed<Result> = { readonly value: Result };

export function foldTree<Item, Result>(
  root: Item,
  children: (item: Item) => readonly Item[],
  combine: (
    item: Item,
    index: number,
    childResults: readonly Result[]
  ) => Result
): Result {
  const order = preorder([root], children);
  const stack: Boxed<Result>[] = [];
  for (const [index, item] of [...order.entries()].reverse()) {
    const count = children(item).length;
    const childResults = stack
      .splice(stack.length - count, count)
      .map((boxed) => boxed.value)
      .reverse();
    stack.push({ value: combine(item, index, childResults) });
  }
  return present(stack.pop(), 'folded tree result').value;
}
