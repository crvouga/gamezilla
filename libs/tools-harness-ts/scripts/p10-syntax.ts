import ts from 'typescript';

export function isIdentifierNamed(
  node: ts.Node,
  names: readonly string[]
): boolean {
  return ts.isIdentifier(node) && names.includes(node.text);
}

export function isAssignment(node: ts.BinaryExpression): boolean {
  return (
    node.operatorToken.kind >= ts.SyntaxKind.FirstAssignment &&
    node.operatorToken.kind <= ts.SyntaxKind.LastAssignment
  );
}
