import fc from 'fast-check';

export const TAGS = [
  'div',
  'span',
  'button',
  'a',
  'a-href',
  'input-text',
  'input-checkbox',
  'input-hidden',
  'textarea',
  'select',
] as const;

export type Tag = (typeof TAGS)[number];

export const HIDES = ['shown', 'hidden', 'display', 'inert', 'aria'] as const;

export type Hide = (typeof HIDES)[number];

export type NodeSpec = {
  readonly tag: Tag;
  readonly tabindex: string | null;
  readonly disabled: boolean;
  readonly hide: Hide;
  readonly children: readonly NodeSpec[];
};

const { tree } = fc.letrec<{ tree: NodeSpec }>((tie) => ({
  tree: fc.record({
    tag: fc.constantFrom(...TAGS),
    tabindex: fc.constantFrom(null, null, null, '-1', '0', '1', '2', '3', 'x'),
    disabled: fc.boolean(),
    hide: fc.constantFrom<Hide>('shown', 'shown', 'shown', 'shown', ...HIDES),
    children: fc.oneof(
      { maxDepth: 3, depthIdentifier: 'tree' },
      fc.constant<readonly NodeSpec[]>([]),
      fc.array(tie('tree'), { maxLength: 3 })
    ),
  }),
}));

const VOID_OR_LEAF = new Set<Tag>([
  'input-text',
  'input-checkbox',
  'input-hidden',
  'textarea',
  'select',
]);

const MAX_TREE_STEPS = 100_000;

type Pruning = {
  readonly source: readonly NodeSpec[];
  readonly target: NodeSpec[];
};

function prune(nodes: readonly NodeSpec[]): NodeSpec[] {
  const roots: NodeSpec[] = [];
  const pending: Pruning[] = [{ source: nodes, target: roots }];
  for (let step = 0; step < MAX_TREE_STEPS; step++) {
    const job = pending.pop();
    if (job === undefined) return roots;
    for (const node of job.source) {
      const children: NodeSpec[] = [];
      job.target.push({ ...node, children });
      if (!VOID_OR_LEAF.has(node.tag)) {
        pending.push({ source: node.children, target: children });
      }
    }
  }
  throw new Error(`prune: tree exceeds ${String(MAX_TREE_STEPS)} lists`);
}

export const arbPage = fc
  .array(tree, { minLength: 1, maxLength: 5 })
  .map(prune);

function open(tag: Tag): { readonly name: string; readonly type?: string } {
  if (tag === 'a-href') return { name: 'a' };
  if (tag.startsWith('input-')) {
    return { name: 'input', type: tag.slice('input-'.length) };
  }
  return { name: tag };
}

function attributes(node: NodeSpec, id: string): [string, string][] {
  const out: [string, string][] = [['id', id]];
  const { type } = open(node.tag);
  if (type !== undefined) out.push(['type', type]);
  if (node.tag === 'a-href') out.push(['href', '#']);
  if (node.tabindex !== null) out.push(['tabindex', node.tabindex]);
  if (node.disabled) out.push(['disabled', '']);
  if (node.hide === 'hidden') out.push(['hidden', '']);
  if (node.hide === 'display') out.push(['style', 'display:none']);
  if (node.hide === 'inert') out.push(['inert', '']);
  if (node.hide === 'aria') out.push(['aria-hidden', 'true']);
  return out;
}

type Pending<C> = {
  readonly node: NodeSpec;
  readonly context: C;
};

export function walk<C>(
  nodes: readonly NodeSpec[],
  context: C,
  visit: (node: NodeSpec, id: string, context: C) => C
): void {
  let next = 0;
  const stack: Pending<C>[] = nodes
    .map((node) => ({ node, context }))
    .reverse();
  for (let step = 0; step < MAX_TREE_STEPS; step++) {
    const item = stack.pop();
    if (item === undefined) return;
    const inner = visit(item.node, `n${String(next++)}`, item.context);
    for (const child of [...item.node.children].reverse()) {
      stack.push({ node: child, context: inner });
    }
  }
  if (stack.length > 0) {
    throw new Error(`walk: tree exceeds ${String(MAX_TREE_STEPS)} nodes`);
  }
}

export function build(document: Document, nodes: readonly NodeSpec[]): void {
  walk<Element>(nodes, document.body, (node, id, parent) => {
    const element = document.createElement(open(node.tag).name);
    for (const [name, value] of attributes(node, id)) {
      element.setAttribute(name, value);
    }
    parent.appendChild(element);
    return element;
  });
}
