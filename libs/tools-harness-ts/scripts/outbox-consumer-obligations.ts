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

type Callable = ts.FunctionLikeDeclaration;

type Unit = {
  readonly file: ts.SourceFile;
  readonly functions: ReadonlyMap<string, Callable>;
};

export type ConsumerUnits = {
  unit(path: string): Unit | null;
};

function walk(node: ts.Node, visit: (node: ts.Node) => boolean | void): void {
  if (visit(node) === false) return;
  ts.forEachChild(node, (child) => walk(child, visit));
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
  if (handler === undefined) return null;
  if (ts.isMethodDeclaration(handler)) return handler;
  if (ts.isShorthandPropertyAssignment(handler))
    return unit.functions.get(handler.name.text) ?? null;
  if (!ts.isPropertyAssignment(handler)) return null;
  const init = handler.initializer;
  if (ts.isArrowFunction(init) || ts.isFunctionExpression(init)) return init;
  if (ts.isIdentifier(init)) return unit.functions.get(init.text) ?? null;
  return null;
}

function importedFunction(
  unit: Unit,
  name: string,
  units: ConsumerUnits
): { readonly unit: Unit; readonly fn: Callable } | null {
  for (const statement of unit.file.statements) {
    if (
      !ts.isImportDeclaration(statement) ||
      !ts.isStringLiteral(statement.moduleSpecifier) ||
      !statement.moduleSpecifier.text.startsWith('.')
    )
      continue;
    const bindings = statement.importClause?.namedBindings;
    if (bindings === undefined || !ts.isNamedImports(bindings)) continue;
    const element = bindings.elements.find((e) => e.name.text === name);
    if (element === undefined) continue;
    const target = posix.join(
      posix.dirname(unit.file.fileName),
      statement.moduleSpecifier.text
    );
    const exported = (element.propertyName ?? element.name).text;
    for (const candidate of [`${target}.ts`, `${target}.tsx`]) {
      const other = units.unit(candidate);
      const fn = other?.functions.get(exported);
      if (other !== null && fn !== undefined) return { unit: other, fn };
    }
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
): { readonly unit: Unit; readonly fn: Callable } | null {
  if (!ts.isIdentifier(call.expression)) return null;
  const name = call.expression.text;
  const local = unit.functions.get(name);
  if (local !== undefined) return { unit, fn: local };
  return importedFunction(unit, name, units);
}

function isRequestScopedRead(node: ts.Node): boolean {
  if (!ts.isIdentifier(node) || !REQUEST_SCOPED.has(node.text)) return false;
  const parent = node.parent;
  return !(
    (ts.isPropertyAssignment(parent) && parent.name === node) ||
    ts.isImportSpecifier(parent) ||
    ts.isBindingElement(parent)
  );
}

function requestStoreReads(
  start: { readonly unit: Unit; readonly fn: Callable },
  units: ConsumerUnits
): ConsumerFinding[] {
  const findings: ConsumerFinding[] = [];
  const seen = new Set<Callable>();
  const visit = (current: { readonly unit: Unit; readonly fn: Callable }) => {
    if (seen.has(current.fn)) return;
    seen.add(current.fn);
    walk(current.fn, (node) => {
      if (isRequestScopedRead(node) && current.unit === start.unit)
        findings.push({
          node,
          message: `an outbox consumer reads ${(node as ts.Identifier).text}: the scheduled round runs outside any request, so a request-scoped store is missing there; use the delivery's ctx.tx and ports`,
        });
      else if (isRequestScopedRead(node))
        findings.push({
          node: start.fn,
          message: `an outbox consumer reaches ${(node as ts.Identifier).text} through ${current.unit.file.fileName}: the scheduled round runs outside any request; pass the delivery's ctx.tx and ports down instead`,
        });
      if (ts.isCallExpression(node)) {
        const callee = resolveCall(current.unit, node, units);
        if (callee !== null) visit(callee);
      }
    });
  };
  visit(start);
  return findings;
}

function schedulesIn(
  node: ts.Node,
  unit: Unit,
  units: ConsumerUnits,
  seen: Set<Callable>
): boolean {
  let found = false;
  walk(node, (child) => {
    if (found) return false;
    if (child !== node && ts.isFunctionLike(child)) return false;
    if (!ts.isCallExpression(child)) return true;
    const name = calleeIdentifier(child);
    if (name !== null && SCHEDULER.test(name)) {
      found = true;
      return false;
    }
    const callee = resolveCall(unit, child, units);
    if (callee !== null && !seen.has(callee.fn)) {
      seen.add(callee.fn);
      if (
        callee.fn.body !== undefined &&
        schedulesIn(callee.fn.body, callee.unit, units, seen)
      )
        found = true;
    }
    return true;
  });
  return found;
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

function unconditionalCalls(node: ts.Node): ts.CallExpression[] {
  const calls: ts.CallExpression[] = [];
  const visit = (child: ts.Node): void => {
    if (ts.isFunctionLike(child)) return;
    if (ts.isConditionalExpression(child)) {
      visit(child.condition);
      return;
    }
    if (
      ts.isBinaryExpression(child) &&
      SHORT_CIRCUIT.has(child.operatorToken.kind)
    ) {
      visit(child.left);
      return;
    }
    if (ts.isCallExpression(child)) calls.push(child);
    ts.forEachChild(child, visit);
  };
  visit(node);
  return calls;
}

function callSchedules(
  call: ts.CallExpression,
  unit: Unit,
  units: ConsumerUnits
): boolean {
  const name = calleeIdentifier(call);
  if (name !== null && SCHEDULER.test(name)) return true;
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

function scheduledBefore(
  point: ts.Statement,
  body: ts.Block,
  unit: Unit,
  units: ConsumerUnits
): boolean {
  if (alwaysSchedules(point, unit, units)) return true;
  for (let node: ts.Node = point; node !== body; node = node.parent) {
    const parent = node.parent;
    if (!ts.isBlock(parent) && !ts.isSourceFile(parent)) continue;
    const index = parent.statements.indexOf(node as ts.Statement);
    if (
      parent.statements
        .slice(0, index)
        .some((statement) => alwaysSchedules(statement, unit, units))
    )
      return true;
  }
  return false;
}

function completesAbruptly(statement: ts.Statement | undefined): boolean {
  if (statement === undefined) return false;
  if (ts.isReturnStatement(statement) || ts.isThrowStatement(statement))
    return true;
  if (ts.isBlock(statement))
    return completesAbruptly(statement.statements.at(-1));
  if (ts.isIfStatement(statement))
    return (
      statement.elseStatement !== undefined &&
      completesAbruptly(statement.thenStatement) &&
      completesAbruptly(statement.elseStatement)
    );
  return false;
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
