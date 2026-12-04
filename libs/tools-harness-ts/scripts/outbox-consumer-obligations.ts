import { posix } from 'node:path';
import ts from 'typescript';

export type ConsumerFinding = {
  readonly node: ts.Node;
  readonly message: string;
};

const REQUEST_SCOPED = new Set([
  'requireRequestStore',
  'apiRequestAsyncLocalStorage',
  'openRequestSqlClient',
  'getSqlClient',
  'getSql',
  'getDb',
]);

const SCHEDULER = /^schedule[A-Z]/;

const CONSUMER_TEXT = /\bhandler\b/;

const MAX_TREE_NODES = 1 << 24;
const MAX_ANCESTORS = 1 << 16;

type Callable = ts.FunctionLikeDeclaration;

type Unit = {
  readonly file: ts.SourceFile;
  readonly functions: ReadonlyMap<string, Callable>;
};

type Resolved = { readonly unit: Unit; readonly fn: Callable };

export type ConsumerUnits = {
  unit(path: string): Unit | null;
};

function childrenOf(node: ts.Node): ts.Node[] {
  const children: ts.Node[] = [];
  ts.forEachChild(node, (child) => {
    children.push(child);
  });
  return children;
}

function walkTree(
  root: ts.Node,
  expand: (node: ts.Node) => readonly ts.Node[]
): void {
  const pending: ts.Node[] = [root];
  for (let visited = 0; visited < MAX_TREE_NODES; visited++) {
    const node = pending.pop();
    if (node === undefined) return;
    pending.push(...[...expand(node)].reverse());
  }
  throw new RangeError(
    `outbox consumer scan visited more than ${String(MAX_TREE_NODES)} syntax nodes`
  );
}

function walk(root: ts.Node, visit: (node: ts.Node) => boolean | void): void {
  walkTree(root, (node) => (visit(node) === false ? [] : childrenOf(node)));
}

function topLevelFunctions(file: ts.SourceFile): Map<string, Callable> {
  const functions = new Map<string, Callable>();
  for (const statement of file.statements) {
    if (ts.isFunctionDeclaration(statement) && statement.name !== undefined)
      functions.set(statement.name.text, statement);
    if (!ts.isVariableStatement(statement)) continue;
    for (const declaration of statement.declarationList.declarations) {
      const init = declaration.initializer;
      if (
        ts.isIdentifier(declaration.name) &&
        init !== undefined &&
        (ts.isArrowFunction(init) || ts.isFunctionExpression(init))
      )
        functions.set(declaration.name.text, init);
    }
  }
  return functions;
}

export function consumerUnits(
  parse: (path: string) => ts.SourceFile | null
): ConsumerUnits {
  const cache = new Map<string, Unit | null>();
  return {
    unit(path) {
      if (!cache.has(path)) {
        const file = parse(path);
        cache.set(
          path,
          file === null ? null : { file, functions: topLevelFunctions(file) }
        );
      }
      return cache.get(path) ?? null;
    },
  };
}

function propertyNamed(
  literal: ts.ObjectLiteralExpression,
  name: string
): ts.ObjectLiteralElementLike | undefined {
  return literal.properties.find(
    (property) =>
      property.name !== undefined &&
      (ts.isIdentifier(property.name) || ts.isStringLiteral(property.name)) &&
      property.name.text === name
  );
}

function functionOf(init: ts.Expression, unit: Unit): Callable | null {
  if (ts.isArrowFunction(init) || ts.isFunctionExpression(init)) return init;
  if (ts.isIdentifier(init)) return unit.functions.get(init.text) ?? null;
  return null;
}

function handlerFunction(
  handler: ts.ObjectLiteralElementLike,
  unit: Unit
): Callable | null {
  if (ts.isMethodDeclaration(handler)) return handler;
  if (ts.isShorthandPropertyAssignment(handler))
    return unit.functions.get(handler.name.text) ?? null;
  if (!ts.isPropertyAssignment(handler)) return null;
  return functionOf(handler.initializer, unit);
}

function handlerOf(
  literal: ts.ObjectLiteralExpression,
  unit: Unit
): Callable | null {
  if (
    propertyNamed(literal, 'id') === undefined ||
    propertyNamed(literal, 'on') === undefined
  )
    return null;
  const handler = propertyNamed(literal, 'handler');
  return handler === undefined ? null : handlerFunction(handler, unit);
}

type NamedImport = {
  readonly specifier: string;
  readonly element: ts.ImportSpecifier;
};

function namedImport(
  statement: ts.Statement,
  name: string
): NamedImport | undefined {
  if (
    !ts.isImportDeclaration(statement) ||
    !ts.isStringLiteral(statement.moduleSpecifier) ||
    !statement.moduleSpecifier.text.startsWith('.')
  )
    return undefined;
  const bindings = statement.importClause?.namedBindings;
  if (bindings === undefined || !ts.isNamedImports(bindings)) return undefined;
  const element = bindings.elements.find((e) => e.name.text === name);
  return element === undefined
    ? undefined
    : { specifier: statement.moduleSpecifier.text, element };
}

function firstFunction(
  target: string,
  exported: string,
  units: ConsumerUnits
): Resolved | null {
  for (const candidate of [`${target}.ts`, `${target}.tsx`]) {
    const other = units.unit(candidate);
    const fn = other?.functions.get(exported);
    if (other !== null && fn !== undefined) return { unit: other, fn };
  }
  return null;
}

function importedFunction(
  unit: Unit,
  name: string,
  units: ConsumerUnits
): Resolved | null {
  for (const statement of unit.file.statements) {
    const imported = namedImport(statement, name);
    if (imported === undefined) continue;
    const target = posix.join(
      posix.dirname(unit.file.fileName),
      imported.specifier
    );
    const exported = (imported.element.propertyName ?? imported.element.name)
      .text;
    const found = firstFunction(target, exported, units);
    if (found !== null) return found;
  }
  return null;
}

function calleeIdentifier(call: ts.CallExpression): string | null {
  const callee = call.expression;
  if (ts.isIdentifier(callee)) return callee.text;
  if (ts.isPropertyAccessExpression(callee)) return callee.name.text;
  return null;
}

function resolveCall(
  unit: Unit,
  call: ts.CallExpression,
  units: ConsumerUnits
): Resolved | null {
  if (!ts.isIdentifier(call.expression)) return null;
  const name = call.expression.text;
  const local = unit.functions.get(name);
  if (local !== undefined) return { unit, fn: local };
  return importedFunction(unit, name, units);
}

function requestScopedRead(node: ts.Node): string | undefined {
  if (!ts.isIdentifier(node) || !REQUEST_SCOPED.has(node.text))
    return undefined;
  const parent = node.parent;
  const keyOrBinding =
    (ts.isPropertyAssignment(parent) && parent.name === node) ||
    ts.isImportSpecifier(parent) ||
    ts.isBindingElement(parent);
  return keyOrBinding ? undefined : node.text;
}

function requestStoreFinding(
  read: string,
  node: ts.Node,
  current: Resolved,
  start: Resolved
): ConsumerFinding {
  if (current.unit === start.unit)
    return {
      node,
      message: `an outbox consumer reads ${read}: the scheduled round runs outside any request, so a request-scoped store is missing there; use the delivery's ctx.tx and ports`,
    };
  return {
    node: start.fn,
    message: `an outbox consumer reaches ${read} through ${current.unit.file.fileName}: the scheduled round runs outside any request; pass the delivery's ctx.tx and ports down instead`,
  };
}

function requestStoreReads(
  start: Resolved,
  units: ConsumerUnits
): ConsumerFinding[] {
  const findings: ConsumerFinding[] = [];
  const seen = new Set<Callable>();
  const pending: Resolved[] = [start];
  for (const current of pending) {
    if (seen.has(current.fn)) continue;
    seen.add(current.fn);
    walk(current.fn, (node) => {
      const read = requestScopedRead(node);
      if (read !== undefined)
        findings.push(requestStoreFinding(read, node, current, start));
      if (ts.isCallExpression(node)) {
        const callee = resolveCall(current.unit, node, units);
        if (callee !== null) pending.push(callee);
      }
    });
  }
  return findings;
}

function isSchedulerCall(call: ts.CallExpression): boolean {
  const name = calleeIdentifier(call);
  return name !== null && SCHEDULER.test(name);
}

function ownCalls(root: ts.Node): ts.CallExpression[] {
  const calls: ts.CallExpression[] = [];
  walk(root, (node) => {
    if (node !== root && ts.isFunctionLike(node)) return false;
    if (ts.isCallExpression(node)) calls.push(node);
    return true;
  });
  return calls;
}

function schedulesIn(
  node: ts.Node,
  unit: Unit,
  units: ConsumerUnits,
  seen: Set<Callable>
): boolean {
  const pending: { readonly node: ts.Node; readonly unit: Unit }[] = [
    { node, unit },
  ];
  for (const current of pending) {
    for (const call of ownCalls(current.node)) {
      if (isSchedulerCall(call)) return true;
      const callee = resolveCall(current.unit, call, units);
      if (callee === null || seen.has(callee.fn)) continue;
      seen.add(callee.fn);
      if (callee.fn.body !== undefined)
        pending.push({ node: callee.fn.body, unit: callee.unit });
    }
  }
  return false;
}

function unconditionalPart(statement: ts.Statement): ts.Node | null {
  if (ts.isExpressionStatement(statement)) return statement.expression;
  if (ts.isReturnStatement(statement)) return statement.expression ?? null;
  if (ts.isVariableStatement(statement)) return statement.declarationList;
  return null;
}

const SHORT_CIRCUIT = new Set([
  ts.SyntaxKind.AmpersandAmpersandToken,
  ts.SyntaxKind.BarBarToken,
  ts.SyntaxKind.QuestionQuestionToken,
]);

function unconditionalChildren(child: ts.Node): ts.Node[] {
  if (ts.isConditionalExpression(child)) return [child.condition];
  if (
    ts.isBinaryExpression(child) &&
    SHORT_CIRCUIT.has(child.operatorToken.kind)
  )
    return [child.left];
  return childrenOf(child);
}

function unconditionalCalls(node: ts.Node): ts.CallExpression[] {
  const calls: ts.CallExpression[] = [];
  walkTree(node, (child) => {
    if (ts.isFunctionLike(child)) return [];
    if (ts.isCallExpression(child)) calls.push(child);
    return unconditionalChildren(child);
  });
  return calls;
}

function callSchedules(
  call: ts.CallExpression,
  unit: Unit,
  units: ConsumerUnits
): boolean {
  if (isSchedulerCall(call)) return true;
  const callee = resolveCall(unit, call, units);
  return (
    callee?.fn.body !== undefined &&
    schedulesIn(callee.fn.body, callee.unit, units, new Set([callee.fn]))
  );
}

function alwaysSchedules(
  statement: ts.Statement,
  unit: Unit,
  units: ConsumerUnits
): boolean {
  const part = unconditionalPart(statement);
  if (part === null) return false;
  return unconditionalCalls(part).some((call) =>
    callSchedules(call, unit, units)
  );
}

function earlierStatementSchedules(
  node: ts.Node,
  parent: ts.Node,
  unit: Unit,
  units: ConsumerUnits
): boolean {
  if (!ts.isBlock(parent) && !ts.isSourceFile(parent)) return false;
  const index = parent.statements.findIndex((statement) => statement === node);
  return parent.statements
    .slice(0, index)
    .some((statement) => alwaysSchedules(statement, unit, units));
}

function scheduledBefore(
  point: ts.Statement,
  body: ts.Block,
  unit: Unit,
  units: ConsumerUnits
): boolean {
  if (alwaysSchedules(point, unit, units)) return true;
  let node: ts.Node = point;
  for (let step = 0; step < MAX_ANCESTORS && node !== body; step++) {
    const parent = node.parent;
    if (earlierStatementSchedules(node, parent, unit, units)) return true;
    node = parent;
  }
  if (node === body) return false;
  throw new RangeError(
    `outbox consumer ancestry is deeper than ${String(MAX_ANCESTORS)} nodes`
  );
}

function completesAbruptly(statement: ts.Statement | undefined): boolean {
  const pending: (ts.Statement | undefined)[] = [statement];
  for (const current of pending) {
    if (current === undefined) return false;
    if (ts.isReturnStatement(current) || ts.isThrowStatement(current)) continue;
    if (ts.isBlock(current)) pending.push(current.statements.at(-1));
    else if (ts.isIfStatement(current) && current.elseStatement !== undefined)
      pending.push(current.thenStatement, current.elseStatement);
    else return false;
  }
  return true;
}

function completionPoints(body: ts.Block): ts.Statement[] {
  const points: ts.Statement[] = [];
  walk(body, (node) => {
    if (node !== body && ts.isFunctionLike(node)) return false;
    if (ts.isReturnStatement(node)) points.push(node);
    return true;
  });
  const last = body.statements.at(-1);
  if (last !== undefined && !completesAbruptly(last)) points.push(last);
  return points;
}

function unscheduledCompletions(
  handler: Callable,
  unit: Unit,
  units: ConsumerUnits
): ConsumerFinding[] {
  const body = handler.body;
  if (body === undefined || !ts.isBlock(body)) return [];
  if (!schedulesIn(body, unit, units, new Set())) return [];
  return completionPoints(body)
    .filter((point) => !scheduledBefore(point, body, unit, units))
    .map((node) => ({
      node,
      message:
        'this outbox consumer schedules its own successor, but this path completes without scheduling it, so the chain ends silently; call its schedule function on every completing path (or throw so the delivery retries)',
    }));
}

export function outboxConsumerObligations(
  path: string,
  units: ConsumerUnits
): ConsumerFinding[] {
  const unit = units.unit(path);
  if (unit === null || !CONSUMER_TEXT.test(unit.file.text)) return [];
  const findings: ConsumerFinding[] = [];
  walk(unit.file, (node) => {
    if (!ts.isObjectLiteralExpression(node)) return;
    const handler = handlerOf(node, unit);
    if (handler === null) return;
    findings.push(
      ...requestStoreReads({ unit, fn: handler }, units),
      ...unscheduledCompletions(handler, unit, units)
    );
  });
  return findings;
}
