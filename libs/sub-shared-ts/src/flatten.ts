import { assert } from '@pkgs/assert-root-shared-ts/singleton';

type SubNode<T extends { readonly name: string }> = T & {
  readonly subs?: readonly SubNode<T>[] | undefined;
};

/** Upper bound on walk steps (one enter and one leave per sub); no real composition comes near it. */
const MAX_WALK_STEPS = 1_000_000;

type WalkStep<T extends { readonly name: string }> = {
  readonly node: SubNode<T>;
  readonly leaving: boolean;
};

type WalkState<T extends { readonly name: string }> = {
  readonly flat: SubNode<T>[];
  readonly names: Set<string>;
  readonly active: Set<SubNode<T>>;
};

function enterSub<T extends { readonly name: string }>(
  state: WalkState<T>,
  node: SubNode<T>,
  label: string
): void {
  assert.ok(!state.active.has(node), `${label}: walk re-enters '${node.name}'`);
  assert.ok(
    !state.names.has(node.name),
    `${label}: duplicate sub '${node.name}'`
  );
  state.active.add(node);
  state.names.add(node.name);
  state.flat.push(node);
}

function pushChildren<T extends { readonly name: string }>(
  pending: WalkStep<T>[],
  node: SubNode<T>
): void {
  pending.push({ node, leaving: true });
  const children = [...(node.subs ?? [])].reverse();
  for (const child of children) pending.push({ node: child, leaving: false });
}

export function flattenSubs<T extends { readonly name: string }>(
  nodes: readonly SubNode<T>[],
  label: string
): SubNode<T>[] {
  const state: WalkState<T> = {
    flat: [],
    names: new Set<string>(),
    active: new Set<SubNode<T>>(),
  };
  const pending: WalkStep<T>[] = nodes
    .map((node): WalkStep<T> => ({ node, leaving: false }))
    .reverse();
  for (let step = 0; step < MAX_WALK_STEPS; step++) {
    const next = pending.pop();
    if (next === undefined) return state.flat;
    if (next.leaving) {
      state.active.delete(next.node);
    } else {
      enterSub(state, next.node, label);
      pushChildren(pending, next.node);
    }
  }
  throw new RangeError(
    `${label}: sub tree exceeds ${MAX_WALK_STEPS} walk steps`
  );
}
