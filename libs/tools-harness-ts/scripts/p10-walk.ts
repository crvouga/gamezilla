import ts from 'typescript';

const MAX_AST_VISITS = 5_000_000;

export type AstVisitor = {
  readonly enter: (node: ts.Node) => void;
  readonly exit: (node: ts.Node) => void;
};

type Pending = { readonly node: ts.Node; readonly leaving: boolean };

export function walkAst(root: ts.Node, visitor: AstVisitor): void {
  const pending: Pending[] = [{ node: root, leaving: false }];
  for (let visits = 0; visits < MAX_AST_VISITS; visits++) {
    const next = pending.pop();
    if (next === undefined) return;
    if (next.leaving) {
      visitor.exit(next.node);
      continue;
    }
    visitor.enter(next.node);
    pending.push({ node: next.node, leaving: true });
    const children: ts.Node[] = [];
    ts.forEachChild(next.node, (child) => {
      children.push(child);
    });
    for (let index = children.length - 1; index >= 0; index--) {
      const child = children[index];
      if (child !== undefined) pending.push({ node: child, leaving: false });
    }
  }
  throw new Error(
    `syntax tree exceeds ${MAX_AST_VISITS} nodes; the analysis cannot establish its result`
  );
}
