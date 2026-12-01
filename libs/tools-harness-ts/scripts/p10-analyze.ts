import ts from 'typescript';
import { recursionFindings } from './p10-recursion';
import { P10_THRESHOLDS, type P10Finding, type P10RuleId } from './p10-rules';
import { createResolver, isReferenceName, type Resolver } from './p10-scope';
import { walkAst } from './p10-walk';

type FunctionNode =
  | ts.FunctionDeclaration
  | ts.FunctionExpression
  | ts.ArrowFunction
  | ts.MethodDeclaration
  | ts.ConstructorDeclaration
  | ts.GetAccessorDeclaration
  | ts.SetAccessorDeclaration;

type Frame = {
  readonly node: FunctionNode;
  statements: number;
  complexity: number;
  depth: number;
  deepest: number;
  deepestLine: number;
};

export function isFunctionNode(node: ts.Node): node is FunctionNode {
  return (
    (ts.isFunctionDeclaration(node) ||
      ts.isFunctionExpression(node) ||
      ts.isArrowFunction(node) ||
      ts.isMethodDeclaration(node) ||
      ts.isConstructorDeclaration(node) ||
      ts.isGetAccessorDeclaration(node) ||
      ts.isSetAccessorDeclaration(node)) &&
    node.body !== undefined
  );
}

const BRANCHING_OPERATORS: ReadonlySet<ts.SyntaxKind> = new Set([
  ts.SyntaxKind.AmpersandAmpersandToken,
  ts.SyntaxKind.BarBarToken,
  ts.SyntaxKind.QuestionQuestionToken,
]);

const BRANCHING_KINDS: ReadonlySet<ts.SyntaxKind> = new Set([
  ts.SyntaxKind.IfStatement,
  ts.SyntaxKind.ForStatement,
  ts.SyntaxKind.ForInStatement,
  ts.SyntaxKind.ForOfStatement,
  ts.SyntaxKind.WhileStatement,
  ts.SyntaxKind.DoStatement,
  ts.SyntaxKind.CaseClause,
  ts.SyntaxKind.CatchClause,
  ts.SyntaxKind.ConditionalExpression,
]);

export function branchWeight(node: ts.Node): number {
  if (ts.isBinaryExpression(node))
    return BRANCHING_OPERATORS.has(node.operatorToken.kind) ? 1 : 0;
  return BRANCHING_KINDS.has(node.kind) ? 1 : 0;
}

const STATEMENT_KINDS: ReadonlySet<ts.SyntaxKind> = new Set([
  ts.SyntaxKind.ExpressionStatement,
  ts.SyntaxKind.VariableStatement,
  ts.SyntaxKind.ReturnStatement,
  ts.SyntaxKind.IfStatement,
  ts.SyntaxKind.ForStatement,
  ts.SyntaxKind.ForInStatement,
  ts.SyntaxKind.ForOfStatement,
  ts.SyntaxKind.WhileStatement,
  ts.SyntaxKind.DoStatement,
  ts.SyntaxKind.SwitchStatement,
  ts.SyntaxKind.TryStatement,
  ts.SyntaxKind.ThrowStatement,
  ts.SyntaxKind.BreakStatement,
  ts.SyntaxKind.ContinueStatement,
]);

export function nestsControl(node: ts.Node): boolean {
  if (ts.isIfStatement(node))
    return !(
      ts.isIfStatement(node.parent) && node.parent.elseStatement === node
    );
  return (
    ts.isForStatement(node) ||
    ts.isForInStatement(node) ||
    ts.isForOfStatement(node) ||
    ts.isWhileStatement(node) ||
    ts.isDoStatement(node) ||
    ts.isSwitchStatement(node) ||
    ts.isTryStatement(node)
  );
}

function lineOf(file: ts.SourceFile, position: number): number {
  return file.getLineAndCharacterOfPosition(position).line + 1;
}

function countNonBlankLines(file: ts.SourceFile, node: ts.Node): number {
  const first = lineOf(file, node.getStart(file));
  const last = lineOf(file, node.end);
  const lines = file.text.split('\n');
  let count = 0;
  for (let line = first; line <= last; line++) {
    if ((lines[line - 1] ?? '').trim().length > 0) count++;
  }
  return count;
}

function functionLabel(node: FunctionNode): string {
  if (ts.isConstructorDeclaration(node)) return 'constructor';
  const named = node.name;
  if (named !== undefined && !ts.isComputedPropertyName(named))
    return named.getText();
  const parent = node.parent;
  if (ts.isVariableDeclaration(parent) && ts.isIdentifier(parent.name))
    return parent.name.text;
  if (ts.isPropertyAssignment(parent) || ts.isPropertyDeclaration(parent))
    return parent.name.getText();
  return 'anonymous function';
}

function frameFindings(file: ts.SourceFile, frame: Frame): P10Finding[] {
  const findings: P10Finding[] = [];
  const line = lineOf(file, frame.node.getStart(file));
  const label = functionLabel(frame.node);
  const span = lineOf(file, frame.node.end) - line + 1;
  if (frame.complexity > P10_THRESHOLDS.maxCyclomaticComplexity)
    findings.push({
      rule: 'P10-1-COMPLEXITY',
      line,
      message: `${label} has cyclomatic complexity ${frame.complexity}; the limit is ${P10_THRESHOLDS.maxCyclomaticComplexity}. Extract cohesive helpers.`,
    });
  if (frame.deepest > P10_THRESHOLDS.maxNestingDepth)
    findings.push({
      rule: 'P10-1-NESTING',
      line: frame.deepestLine,
      message: `${label} nests control flow ${frame.deepest} deep; the limit is ${P10_THRESHOLDS.maxNestingDepth}. Return early or extract the inner block.`,
    });
  const lines =
    span > P10_THRESHOLDS.maxFunctionLines
      ? countNonBlankLines(file, frame.node)
      : 0;
  const size = Math.max(lines, frame.statements);
  if (size > P10_THRESHOLDS.maxFunctionLines)
    findings.push({
      rule: 'P10-4-FUNCTION-LINES',
      line,
      message: `${label} spans ${lines} lines and ${frame.statements} statements; the limit is ${P10_THRESHOLDS.maxFunctionLines} of either. Split it into cohesive units.`,
    });
  return findings;
}

function isIdentifierNamed(node: ts.Node, names: readonly string[]): boolean {
  return ts.isIdentifier(node) && names.includes(node.text);
}

function isGlobalNamed(
  node: ts.Node,
  names: readonly string[],
  resolve: Resolver
): boolean {
  return (
    ts.isIdentifier(node) &&
    names.includes(node.text) &&
    resolve(node) === undefined
  );
}

const GLOBAL_OBJECTS = ['globalThis', 'window', 'self', 'global'];

function isCalleeOf(node: ts.Node): boolean {
  const parent = node.parent;
  return (
    (ts.isCallExpression(parent) || ts.isNewExpression(parent)) &&
    parent.expression === node
  );
}

function isStaticCommonJsRequire(node: ts.Identifier): boolean {
  const call = node.parent;
  if (!ts.isCallExpression(call)) return false;
  const specifier = call.arguments[0];
  return (
    /\.(cjs|js)$/.test(node.getSourceFile().fileName) &&
    specifier !== undefined &&
    ts.isStringLiteralLike(specifier)
  );
}

function identifierMessage(
  node: ts.Identifier,
  resolve: Resolver
): string | undefined {
  const parent = node.parent;
  if (!isReferenceName(node) || resolve(node) !== undefined) return undefined;
  if (node.text === 'eval' && !ts.isTypeReferenceNode(parent))
    return '`eval` runs code the analysis cannot see, even through an alias';
  if (node.text === 'Function' && isCalleeOf(node))
    return 'the `Function` constructor compiles code at runtime';
  return node.text === 'require' &&
    isCalleeOf(node) &&
    !isStaticCommonJsRequire(node)
    ? '`require(...)` loads code the analysis cannot see'
    : undefined;
}

function globalMemberMessage(
  node: ts.PropertyAccessExpression | ts.ElementAccessExpression,
  resolve: Resolver
): string | undefined {
  if (!isGlobalNamed(node.expression, GLOBAL_OBJECTS, resolve))
    return undefined;
  const member = ts.isPropertyAccessExpression(node)
    ? node.name.text
    : ts.isStringLiteralLike(node.argumentExpression)
      ? node.argumentExpression.text
      : undefined;
  return member === 'eval' || member === 'Function'
    ? `reaching \`${member}\` through the global object runs code the analysis cannot see`
    : undefined;
}

function constructorCallMessage(node: ts.Node): string | undefined {
  if (!ts.isCallExpression(node) && !ts.isNewExpression(node)) return undefined;
  const callee = node.expression;
  return ts.isPropertyAccessExpression(callee) &&
    callee.name.text === 'constructor'
    ? 'calling `.constructor(...)` reaches the `Function` constructor'
    : undefined;
}

function isStringArgument(node: ts.Expression | undefined): boolean {
  return (
    node !== undefined &&
    (ts.isStringLiteralLike(node) || ts.isTemplateExpression(node))
  );
}

function timerMessage(
  node: ts.CallExpression,
  resolve: Resolver
): string | undefined {
  const timer = isGlobalNamed(
    node.expression,
    ['setTimeout', 'setInterval'],
    resolve
  );
  return timer && isStringArgument(node.arguments[0])
    ? 'a string handed to a timer is evaluated as code'
    : undefined;
}

function dynamicCodeMessage(
  node: ts.Node,
  resolve: Resolver
): string | undefined {
  if (ts.isWithStatement(node)) return '`with` makes name resolution dynamic';
  if (ts.isIdentifier(node)) return identifierMessage(node, resolve);
  if (ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node))
    return globalMemberMessage(node, resolve);
  if (ts.isCallExpression(node))
    return timerMessage(node, resolve) ?? constructorCallMessage(node);
  return constructorCallMessage(node);
}

function isArgumentsReference(node: ts.Node): boolean {
  if (!ts.isIdentifier(node) || node.text !== 'arguments') return false;
  const parent = node.parent;
  if (ts.isPropertyAccessExpression(parent) && parent.name === node)
    return false;
  if (ts.isPropertyAssignment(parent) && parent.name === node) return false;
  return !ts.isParameter(parent) && !ts.isBindingElement(parent);
}

function memberChainReaches(
  node: ts.Expression,
  names: readonly string[]
): boolean {
  let current: ts.Expression = node;
  for (let hops = 0; hops < 64; hops++) {
    if (ts.isPropertyAccessExpression(current)) {
      if (names.includes(current.name.text)) return true;
      current = current.expression;
    } else if (ts.isElementAccessExpression(current)) {
      current = current.expression;
    } else return false;
  }
  return false;
}

function isAssignment(node: ts.BinaryExpression): boolean {
  return (
    node.operatorToken.kind >= ts.SyntaxKind.FirstAssignment &&
    node.operatorToken.kind <= ts.SyntaxKind.LastAssignment
  );
}

function isPrototypeCall(node: ts.CallExpression): boolean {
  const callee = node.expression;
  if (
    !ts.isPropertyAccessExpression(callee) ||
    !isIdentifierNamed(callee.expression, ['Object', 'Reflect'])
  )
    return false;
  if (callee.name.text === 'setPrototypeOf') return true;
  const target = node.arguments[0];
  return (
    ['defineProperty', 'defineProperties'].includes(callee.name.text) &&
    target !== undefined &&
    memberChainReaches(target, ['prototype', '__proto__'])
  );
}

function prototypeMutation(node: ts.Node): boolean {
  if (ts.isBinaryExpression(node))
    return (
      isAssignment(node) &&
      memberChainReaches(node.left, ['prototype', '__proto__'])
    );
  return ts.isCallExpression(node) && isPrototypeCall(node);
}

function isEmptyFunction(node: ts.Expression | undefined): boolean {
  if (node === undefined) return false;
  if (!ts.isArrowFunction(node) && !ts.isFunctionExpression(node)) return false;
  return ts.isBlock(node.body) && node.body.statements.length === 0;
}

function isEmptyCatchCall(node: ts.CallExpression): boolean {
  const callee = node.expression;
  return (
    ts.isPropertyAccessExpression(callee) &&
    callee.name.text === 'catch' &&
    node.arguments.length === 1 &&
    isEmptyFunction(node.arguments[0])
  );
}

function isAcceptedAssertionType(type: ts.TypeNode): boolean {
  if (type.kind === ts.SyntaxKind.UnknownKeyword) return true;
  return (
    ts.isTypeReferenceNode(type) &&
    ts.isIdentifier(type.typeName) &&
    type.typeName.text === 'const'
  );
}

function declaresDefiniteAssignment(node: ts.Node): boolean {
  return (
    (ts.isVariableDeclaration(node) || ts.isPropertyDeclaration(node)) &&
    node.exclamationToken !== undefined
  );
}

function isModuleMutable(node: ts.Node): boolean {
  if (!ts.isVariableStatement(node) || !ts.isSourceFile(node.parent))
    return false;
  const flags = node.declarationList.flags;
  const declared = node.modifiers?.some(
    (modifier) => modifier.kind === ts.SyntaxKind.DeclareKeyword
  );
  return !declared && (flags & (ts.NodeFlags.Const | ts.NodeFlags.Using)) === 0;
}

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

function unboundedLoopMessage(node: ts.Node): string | undefined {
  if (ts.isWhileStatement(node) || ts.isDoStatement(node))
    return '`while` and `do … while` have no mechanically recognizable bound';
  if (ts.isForStatement(node) && !isBoundedFor(node))
    return 'this `for` does not initialize, compare and step one counter by a constant';
  return undefined;
}

function nodeFindings(
  node: ts.Node,
  resolve: Resolver
): readonly [P10RuleId, string][] {
  const found: [P10RuleId, string][] = [];
  const add = (rule: P10RuleId, message: string | undefined) => {
    if (message !== undefined) found.push([rule, message]);
  };
  add('P10-1-DYNAMIC-CODE', dynamicCodeMessage(node, resolve));
  add('P10-1-LABEL', labelMessage(node));
  add('P10-2-UNBOUNDED-LOOP', unboundedLoopMessage(node));
  add('P10-7-EMPTY-CATCH', emptyCatchMessage(node));
  add('P10-7-TYPE-ASSERTION', assertionMessage(node));
  add('P10-7-NON-NULL', nonNullMessage(node));
  add(
    'P10-7-ANY',
    node.kind === ts.SyntaxKind.AnyKeyword
      ? 'explicit `any` disables type checking'
      : undefined
  );
  add(
    'P10-8-PROTOTYPE-MUTATION',
    prototypeMutation(node)
      ? 'prototype mutation changes behavior the analysis cannot see'
      : undefined
  );
  add(
    'P10-6-MODULE-MUTABLE',
    isModuleMutable(node)
      ? 'a module-level `let` or `var` is shared mutable state'
      : undefined
  );
  add(
    'P10-1-DYNAMIC-CODE',
    isArgumentsReference(node)
      ? '`arguments` hides the parameter list'
      : undefined
  );
  return found;
}

function labelMessage(node: ts.Node): string | undefined {
  if (ts.isLabeledStatement(node))
    return 'labeled statements are goto in disguise';
  return (ts.isBreakStatement(node) || ts.isContinueStatement(node)) &&
    node.label !== undefined
    ? 'a labeled jump is goto in disguise'
    : undefined;
}

function emptyCatchMessage(node: ts.Node): string | undefined {
  if (ts.isCatchClause(node) && node.block.statements.length === 0)
    return 'an empty catch block swallows the failure';
  return ts.isCallExpression(node) && isEmptyCatchCall(node)
    ? '`.catch` with an empty function swallows the failure'
    : undefined;
}

function assertionMessage(node: ts.Node): string | undefined {
  if (
    (ts.isAsExpression(node) || ts.isTypeAssertionExpression(node)) &&
    !isAcceptedAssertionType(node.type)
  )
    return 'a type assertion states a type the compiler did not check';
  return undefined;
}

function nonNullMessage(node: ts.Node): string | undefined {
  return ts.isNonNullExpression(node) || declaresDefiniteAssignment(node)
    ? 'a non-null assertion states a fact the compiler did not check'
    : undefined;
}

function byLineThenRule(a: P10Finding, b: P10Finding): number {
  if (a.line !== b.line) return a.line - b.line;
  if (a.rule === b.rule) return 0;
  return a.rule < b.rule ? -1 : 1;
}

export function analyzeP10(path: string, text: string): readonly P10Finding[] {
  const kind = path.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const file = ts.createSourceFile(
    path,
    text,
    ts.ScriptTarget.Latest,
    true,
    kind
  );
  const findings: P10Finding[] = [];
  const walk: Walk = {
    file,
    frames: [],
    findings,
    resolve: createResolver(),
  };
  walkAst(file, {
    enter: (node) => enterNode(walk, node),
    exit: (node) => exitNode(walk, node),
  });
  findings.push(...recursionFindings(file));
  return findings.sort(byLineThenRule);
}

type Walk = {
  readonly file: ts.SourceFile;
  readonly frames: Frame[];
  readonly findings: P10Finding[];
  readonly resolve: Resolver;
};

function enterNode(walk: Walk, node: ts.Node): void {
  const { file, frames, findings, resolve } = walk;
  const line = lineOf(file, node.getStart(file));
  for (const [rule, message] of nodeFindings(node, resolve))
    findings.push({ rule, line, message });
  if (isFunctionNode(node)) {
    frames.push({
      node,
      statements: 0,
      complexity: 1,
      depth: 0,
      deepest: 0,
      deepestLine: line,
    });
    return;
  }
  if (STATEMENT_KINDS.has(node.kind))
    for (const open of frames) open.statements += 1;
  const frame = frames.at(-1);
  if (frame === undefined) return;
  frame.complexity += branchWeight(node);
  if (!nestsControl(node)) return;
  frame.depth += 1;
  if (frame.depth > frame.deepest) {
    frame.deepest = frame.depth;
    frame.deepestLine = line;
  }
}

function exitNode(walk: Walk, node: ts.Node): void {
  const { file, frames, findings } = walk;
  if (isFunctionNode(node)) {
    const frame = frames.pop();
    if (frame !== undefined) findings.push(...frameFindings(file, frame));
    return;
  }
  const frame = frames.at(-1);
  if (frame !== undefined && nestsControl(node)) frame.depth -= 1;
}
