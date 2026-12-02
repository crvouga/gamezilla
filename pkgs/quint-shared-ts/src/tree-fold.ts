/**
 * What one node of a tree contributes to a fold: either a finished result, or
 * the children to fold first together with the combiner for their results, in
 * the order the children are listed.
 */
export type Expansion<N, R> =
  | { readonly leaf: R }
  | {
      readonly children: readonly N[];
      readonly combine: (results: readonly R[]) => R;
    };

/** The most nodes one fold may visit; a larger tree is refused, not walked without end. */
export const MAX_FOLD_NODES = 10_000_000;

type Pending<N> = { readonly node: N };

/**
 * Folds a tree bottom-up without recursion. The tree is first expanded in
 * pre-order with an explicit stack, then combined by walking that list in
 * reverse, so every node's children are finished before the node itself.
 */
export function foldTree<N, R>(
  root: N,
  expand: (node: N) => Expansion<N, R>,
  limit: number = MAX_FOLD_NODES
): R {
  return combineSteps(expandAll(root, expand, limit));
}

function expandAll<N, R>(
  root: N,
  expand: (node: N) => Expansion<N, R>,
  limit: number
): Expansion<N, R>[] {
  const planned: Expansion<N, R>[] = [];
  const pending: Pending<N>[] = [{ node: root }];
  for (let step = 0; step < limit; step++) {
    const next = pending.pop();
    if (next === undefined) return planned;
    const expansion = expand(next.node);
    planned.push(expansion);
    if ('children' in expansion) {
      pushReversed(
        pending,
        expansion.children.map((node) => ({ node }))
      );
    }
  }
  if (pending.length > 0) {
    throw new RangeError(
      `foldTree: a tree of more than ${String(limit)} nodes is refused`
    );
  }
  return planned;
}

function pushReversed<T>(stack: T[], items: readonly T[]): void {
  for (const item of [...items].reverse()) stack.push(item);
}

function combineSteps<N, R>(planned: readonly Expansion<N, R>[]): R {
  const values: R[] = [];
  for (let index = planned.length - 1; index >= 0; index--) {
    const step = planned[index];
    if (step === undefined)
      throw new Error('foldTree: a planned step is missing');
    values.push(combineStep(step, values));
  }
  const [result] = values;
  if (values.length !== 1 || result === undefined) {
    throw new Error('foldTree: the plan did not reduce to one value');
  }
  return result;
}

/**
 * The values of a node's children sit on top of `values`, first child
 * deepest-last; taking them off the top and reversing restores child order.
 */
function combineStep<N, R>(step: Expansion<N, R>, values: R[]): R {
  if ('leaf' in step) return step.leaf;
  const count = step.children.length;
  const results = values.splice(values.length - count, count).reverse();
  return step.combine(results);
}
