import ts from 'typescript';
import type { P10RuleId } from './p10-rules';

function isRuntimeNamespace(node: ts.Node, filePath: string): boolean {
  return (
    !filePath.endsWith('.d.ts') &&
    ts.isModuleDeclaration(node) &&
    (node.flags & ts.NodeFlags.Namespace) !== 0
  );
}

function isExportStar(node: ts.Node): boolean {
  return (
    ts.isExportDeclaration(node) &&
    node.exportClause === undefined &&
    node.moduleSpecifier !== undefined
  );
}

function isBooleanKeyword(node: ts.Expression): boolean {
  return (
    node.kind === ts.SyntaxKind.TrueKeyword ||
    node.kind === ts.SyntaxKind.FalseKeyword
  );
}

function isConstantBooleanBody(body: ts.ConciseBody): boolean {
  if (!ts.isBlock(body)) return isBooleanKeyword(body);
  if (body.statements.length !== 1) return false;
  const first = body.statements[0];
  return (
    first !== undefined &&
    ts.isReturnStatement(first) &&
    first.expression !== undefined &&
    isBooleanKeyword(first.expression)
  );
}

function isValueIdentifier(node: ts.Node, name: string): boolean {
  if (!ts.isIdentifier(node) || node.text !== name) return false;
  const parent = node.parent;
  if (ts.isPropertyAccessExpression(parent) && parent.name === node)
    return false;
  if (ts.isPropertyAssignment(parent) && parent.name === node) return false;
  return true;
}

function referencesParameter(body: ts.ConciseBody, name: string): boolean {
  const stack: ts.Node[] = [body];
  for (let step = 0; step < 4096 && stack.length > 0; step++) {
    const current = stack.pop();
    if (current === undefined) break;
    if (isValueIdentifier(current, name)) return true;
    ts.forEachChild(current, (child) => {
      stack.push(child);
    });
  }
  return false;
}

function hasFunctionBody(
  node: ts.Node
): node is
  | ts.FunctionDeclaration
  | ts.FunctionExpression
  | ts.ArrowFunction
  | ts.MethodDeclaration {
  return (
    ts.isFunctionDeclaration(node) ||
    ts.isFunctionExpression(node) ||
    ts.isArrowFunction(node) ||
    ts.isMethodDeclaration(node)
  );
}

function isUnsafeTypePredicate(node: ts.Node): boolean {
  if (!hasFunctionBody(node) || node.body === undefined) return false;
  if (node.type === undefined || !ts.isTypePredicateNode(node.type))
    return false;
  const target = node.type.type;
  if (target === undefined || target.kind === ts.SyntaxKind.UnknownKeyword)
    return false;
  if (!ts.isIdentifier(node.type.parameterName)) return false;
  if (isConstantBooleanBody(node.body)) return true;
  return !referencesParameter(node.body, node.type.parameterName.text);
}

export function syntaxBanFindings(
  node: ts.Node,
  filePath: string
): readonly [P10RuleId, string][] {
  const found: [P10RuleId, string][] = [];
  if (ts.isForInStatement(node))
    found.push([
      'P10-2-FOR-IN',
      '`for … in` traverses inherited prototype keys',
    ]);
  if (isExportStar(node))
    found.push([
      'P10-6-EXPORT-STAR',
      '`export *` hides the module export surface',
    ]);
  if (isUnsafeTypePredicate(node))
    found.push([
      'P10-7-UNSAFE-PREDICATE',
      'a type predicate that returns a constant boolean or ignores its parameter is an unchecked assertion',
    ]);
  if (ts.isEnumDeclaration(node))
    found.push(['P10-8-ENUM', 'TypeScript `enum` emits hidden runtime code']);
  if (isRuntimeNamespace(node, filePath))
    found.push([
      'P10-8-NAMESPACE',
      'TypeScript `namespace` emits hidden scope-merging code',
    ]);
  return found;
}
