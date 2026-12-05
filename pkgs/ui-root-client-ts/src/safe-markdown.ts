import { Fragment, type Mark, type Node } from 'prosemirror-model';

const MAX_MARKDOWN_NODES = 100_000;

export function safeMarkdownHref(href: string) {
  return /^(https?:\/\/|mailto:|#|\/)/i.test(href) && !href.startsWith('//');
}

function isSafeMark(mark: Mark): boolean {
  return (
    mark.type.name !== 'link' || safeMarkdownHref(String(mark.attrs['href']))
  );
}

function isUnsafeImage(node: Node): boolean {
  return (
    node.type.name === 'image' && !safeMarkdownHref(String(node.attrs['src']))
  );
}

function preorderNodes(root: Node): Node[] {
  const order: Node[] = [];
  const pending: Node[] = [root];
  for (let step = 0; step < MAX_MARKDOWN_NODES; step++) {
    const next = pending.pop();
    if (next === undefined) return order;
    order.push(next);
    for (const child of next.content.content) pending.push(child);
  }
  if (pending.length === 0) return order;
  throw new RangeError(`markdown document exceeds ${MAX_MARKDOWN_NODES} nodes`);
}

function cleanNodeShallow(node: Node, cleaned: ReadonlyMap<Node, Node>): Node {
  const marks = node.marks.filter(isSafeMark);
  if (node.isText) return node.mark(marks);
  if (isUnsafeImage(node))
    return node.type.schema.text(String(node.attrs['alt'] ?? 'Image'));
  const children: Node[] = [];
  for (const child of node.content.content) {
    const cleanChild = cleaned.get(child);
    if (cleanChild === undefined)
      throw new Error('markdown child was not cleaned before its parent');
    children.push(cleanChild);
  }
  return node.copy(Fragment.from(children)).mark(marks);
}

export function cleanMarkdownNode(root: Node): Node {
  const cleaned = new Map<Node, Node>();
  let result = root;
  for (const node of preorderNodes(root).reverse()) {
    result = cleanNodeShallow(node, cleaned);
    cleaned.set(node, result);
  }
  return result;
}
