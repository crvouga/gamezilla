import ts from 'typescript';
import { isAssignment, isIdentifierNamed } from './p10-syntax';
import { walkAst } from './p10-walk';

function assignedIn(body: ts.Node, name: string): boolean {
  let assigned = false;
  walkAst(body, {
    enter: (node) => {
      if (ts.isBinaryExpression(node) && isAssignment(node))
        assigned = assigned || isIdentifierNamed(node.left, [name]);
      if (ts.isPrefixUnaryExpression(node) || ts.isPostfixUnaryExpression(node))
        assigned =
          assigned ||
          ([
            ts.SyntaxKind.PlusPlusToken,
            ts.SyntaxKind.MinusMinusToken,
          ].includes(node.operator) &&
            isIdentifierNamed(node.operand, [name]));
    },
    exit: () => undefined,
  });
  return assigned;
}

const COUNTER_COMPARISONS: ReadonlySet<ts.SyntaxKind> = new Set([
  ts.SyntaxKind.LessThanToken,
  ts.SyntaxKind.LessThanEqualsToken,
  ts.SyntaxKind.GreaterThanToken,
  ts.SyntaxKind.GreaterThanEqualsToken,
  ts.SyntaxKind.ExclamationEqualsEqualsToken,
]);

function conjuncts(condition: ts.Expression): readonly ts.Expression[] {
  const found: ts.Expression[] = [];
  const pending: ts.Expression[] = [condition];
  for (let steps = 0; steps < 256; steps++) {
    const next = pending.pop();
    if (next === undefined) return found;
    if (
      ts.isBinaryExpression(next) &&
      next.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken
    )
      pending.push(next.left, next.right);
    else found.push(next);
  }
  return [];
}

function comparesCounter(condition: ts.Expression, counter: string): boolean {
  return conjuncts(condition).some(
    (part) =>
      ts.isBinaryExpression(part) &&
      COUNTER_COMPARISONS.has(part.operatorToken.kind) &&
      (isIdentifierNamed(part.left, [counter]) ||
        isIdentifierNamed(part.right, [counter]))
  );
}

function stepsCounter(step: ts.Expression, counter: string): boolean {
  if (ts.isPrefixUnaryExpression(step) || ts.isPostfixUnaryExpression(step))
    return isIdentifierNamed(step.operand, [counter]);
  return (
    ts.isBinaryExpression(step) &&
    [ts.SyntaxKind.PlusEqualsToken, ts.SyntaxKind.MinusEqualsToken].includes(
      step.operatorToken.kind
    ) &&
    isIdentifierNamed(step.left, [counter]) &&
    ts.isNumericLiteral(step.right)
  );
}

function forCounter(node: ts.ForStatement): string | undefined {
  const init = node.initializer;
  if (init === undefined || !ts.isVariableDeclarationList(init))
    return undefined;
  const [only, ...rest] = init.declarations;
  if (only === undefined || rest.length > 0 || only.initializer === undefined)
    return undefined;
  return ts.isIdentifier(only.name) ? only.name.text : undefined;
}

function isBoundedFor(node: ts.ForStatement): boolean {
  const counter = forCounter(node);
  if (counter === undefined || node.condition === undefined) return false;
  if (node.incrementor === undefined) return false;
  return (
    comparesCounter(node.condition, counter) &&
    stepsCounter(node.incrementor, counter) &&
    !assignedIn(node.statement, counter)
  );
}

export function unboundedLoopMessage(node: ts.Node): string | undefined {
  if (ts.isWhileStatement(node) || ts.isDoStatement(node))
    return '`while` and `do … while` have no mechanically recognizable bound';
  if (ts.isForStatement(node) && !isBoundedFor(node))
    return 'this `for` does not initialize, compare and step one counter by a constant';
  return undefined;
}
