import { posix } from 'node:path';
import { isNotificationShapedPath } from '@pkgs/notification-adapter-shared-ts/notification-paths';
import ts from 'typescript';
import {
  consumerUnits,
  outboxConsumerObligations,
} from './outbox-consumer-obligations';
import { isProductionSource } from './production-source';
import { walkSyntaxTree } from './source-imports';

export type PolicySource = { readonly path: string; readonly text: string };

const PORT_HELPERS = new Set([
  'defineNotificationRoute',
  'defineInteractiveReturn',
]);

const ROUTE_METHODS = new Set([
  'get',
  'post',
  'put',
  'patch',
  'delete',
  'all',
  'on',
]);

const WRITE_ACCESS_IMPORT =
  /^@pkgs\/(sql-|outbox-|pubsub-)|\/define-mutation$|(^|[/-])repository$|notify-(user-)?channels$/;

const WRITE_ACCESS_NAMES = new Set([
  'getSqlClient',
  'getSql',
  'sqlClient',
  'transaction',
  'defineMutation',
  'notifyUser',
  'notifyChannels',
  'notifyUserChannels',
]);

const DOMAIN_WRITE_SQL =
  /\b(INSERT\s+INTO|UPDATE\s+[\w."]+\s+SET|DELETE\s+FROM)\b/i;

const DEFERRED_CALLS = new Set([
  'setTimeout',
  'setInterval',
  'setImmediate',
  'queueMicrotask',
  'waitUntil',
]);

const MUTABLE_CONTAINERS = new Set(['Map', 'Set', 'Array', 'WeakMap']);

const GUIDE =
  'notifications are hints, never the source of truth (libs/tools-harness-ts/scripts/notification-independence.ts)';

type Finding = { readonly node: ts.Node; readonly message: string };

function parse(source: PolicySource): ts.SourceFile {
  return ts.createSourceFile(
    source.path,
    source.text,
    ts.ScriptTarget.Latest,
    true,
    source.path.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS
  );
}

function calleeName(call: ts.CallExpression): string | null {
  const callee = call.expression;
  if (ts.isIdentifier(callee)) return callee.text;
  if (ts.isPropertyAccessExpression(callee)) return callee.name.text;
  return null;
}

function callsPortHelper(file: ts.SourceFile, helper: string): boolean {
  let found = false;
  walkSyntaxTree(file, (node) => {
    if (ts.isCallExpression(node) && calleeName(node) === helper) found = true;
  });
  return found;
}

function deferredObligations(file: ts.SourceFile): Finding[] {
  const findings: Finding[] = [];
  walkSyntaxTree(file, (node) => {
    if (ts.isCallExpression(node)) {
      const name = calleeName(node);
      if (name !== null && DEFERRED_CALLS.has(name))
        findings.push({
          node,
          message: `${name} defers work past the response; a lost process loses it. Record a durable outbox or job row in the reconcile entry point instead`,
        });
      if (name === 'then')
        findings.push({
          node,
          message:
            'a .then chain runs after the response; await the reconcile entry point instead',
        });
    }
    if (ts.isVoidExpression(node) && ts.isCallExpression(node.expression))
      findings.push({
        node,
        message:
          'a fire-and-forget promise is lost when the process stops; await it or record a durable outbox or job row',
      });
  });
  for (const statement of file.statements) {
    if (ts.isVariableStatement(statement) && holdsModuleState(statement))
      findings.push({
        node: statement,
        message:
          'module state in an adapter is an in-memory queue that a restart forgets; keep state in the reconcile entry point’s durable records',
      });
  }
  return findings;
}

function isEmptyContainer(initializer: ts.Expression | undefined): boolean {
  if (initializer === undefined) return false;
  if (ts.isArrayLiteralExpression(initializer))
    return initializer.elements.length === 0;
  return (
    ts.isNewExpression(initializer) &&
    ts.isIdentifier(initializer.expression) &&
    MUTABLE_CONTAINERS.has(initializer.expression.text) &&
    (initializer.arguments?.length ?? 0) === 0
  );
}

function holdsModuleState(statement: ts.VariableStatement): boolean {
  const { declarationList } = statement;
  if ((declarationList.flags & ts.NodeFlags.Const) === 0) return true;
  return declarationList.declarations.some((declaration) =>
    isEmptyContainer(declaration.initializer)
  );
}

function writeAccess(file: ts.SourceFile): Finding[] {
  const findings: Finding[] = [];
  for (const statement of file.statements) {
    if (
      ts.isImportDeclaration(statement) &&
      ts.isStringLiteral(statement.moduleSpecifier) &&
      WRITE_ACCESS_IMPORT.test(statement.moduleSpecifier.text)
    )
      findings.push({
        node: statement,
        message: `imports ${statement.moduleSpecifier.text}: a notification adapter verifies and reads the hint, and only the reconcile entry point may reach the database, mutations, the outbox or publishers`,
      });
  }
  walkSyntaxTree(file, (node) => {
    if (ts.isIdentifier(node) && WRITE_ACCESS_NAMES.has(node.text))
      findings.push({
        node,
        message: `uses ${node.text}: a notification adapter receives no database, transaction, mutation or publisher; move the write into the reconcile entry point`,
      });
    if (
      (ts.isStringLiteral(node) ||
        ts.isNoSubstitutionTemplateLiteral(node) ||
        ts.isTemplateHead(node) ||
        ts.isTemplateMiddle(node) ||
        ts.isTemplateTail(node)) &&
      DOMAIN_WRITE_SQL.test(node.text)
    )
      findings.push({
        node,
        message:
          'writes a table: a notification adapter never writes; the reconcile entry point re-reads the authority and writes',
      });
  });
  return findings;
}

function isRouteRegistration(node: ts.Node): boolean {
  return (
    ts.isCallExpression(node) &&
    ts.isPropertyAccessExpression(node.expression) &&
    ROUTE_METHODS.has(node.expression.name.text) &&
    routePath(node) !== null
  );
}

function takesRequestContext(node: ts.Node): boolean {
  if (!ts.isFunctionLike(node)) return false;
  const type = node.parameters[0]?.type;
  return (
    type !== undefined &&
    ts.isTypeReferenceNode(type) &&
    ts.isIdentifier(type.typeName) &&
    type.typeName.text === 'Context'
  );
}

const MAX_ANCESTOR_DEPTH = 10_000;

function insideRequestHandler(node: ts.Node): boolean {
  let current: ts.Node | undefined = node.parent;
  for (
    let depth = 0;
    depth < MAX_ANCESTOR_DEPTH && current !== undefined;
    depth++
  ) {
    if (isRouteRegistration(current) || takesRequestContext(current))
      return true;
    current = current.parent;
  }
  return false;
}

function routePath(call: ts.CallExpression): string | null {
  if (!ts.isPropertyAccessExpression(call.expression)) return null;
  const index = calleeName(call) === 'on' ? 1 : 0;
  const literal = call.arguments[index];
  const routed =
    literal !== undefined &&
    ts.isStringLiteralLike(literal) &&
    literal.text.startsWith('/') &&
    call.arguments.length > index + 1;
  return routed ? literal.text : null;
}

function requestHandlerObligations(file: ts.SourceFile): Finding[] {
  const findings: Finding[] = [];
  const clearsTimers = /\bclear(Timeout|Interval)\b/.test(file.text);
  walkSyntaxTree(file, (node) => {
    if (!insideRequestHandler(node)) return;
    if (ts.isCallExpression(node)) {
      const name = calleeName(node);
      const guard =
        clearsTimers && (name === 'setTimeout' || name === 'setInterval');
      if (name !== null && DEFERRED_CALLS.has(name) && !guard)
        findings.push({
          node,
          message: `${name} in a request handler leaves an obligation in memory; record a durable outbox or job row instead`,
        });
    }
    if (ts.isVoidExpression(node) && ts.isCallExpression(node.expression))
      findings.push({
        node,
        message:
          'a fire-and-forget promise in a request handler is lost when the process stops; await it or record a durable outbox or job row',
      });
  });
  return findings;
}

function importedFrom(file: ts.SourceFile, name: string): string | null {
  for (const statement of file.statements) {
    if (
      !ts.isImportDeclaration(statement) ||
      !ts.isStringLiteral(statement.moduleSpecifier)
    )
      continue;
    const bindings = statement.importClause?.namedBindings;
    if (
      bindings !== undefined &&
      ts.isNamedImports(bindings) &&
      bindings.elements.some((element) => element.name.text === name)
    )
      return statement.moduleSpecifier.text;
  }
  return null;
}

function registersThroughPort(
  handler: ts.Expression | undefined,
  file: ts.SourceFile,
  adapters: ReadonlySet<string>
): boolean {
  if (handler === undefined || !ts.isCallExpression(handler)) return false;
  const name = calleeName(handler);
  if (name === null) return false;
  if (PORT_HELPERS.has(name)) return true;
  const specifier = importedFrom(file, name);
  if (specifier === null || !specifier.startsWith('.')) return false;
  const target = posix.join(posix.dirname(file.fileName), specifier);
  return adapters.has(`${target}.ts`) || adapters.has(`${target}.tsx`);
}

function unportedNotificationRoutes(
  file: ts.SourceFile,
  adapters: ReadonlySet<string>
): Finding[] {
  const findings: Finding[] = [];
  walkSyntaxTree(file, (node) => {
    if (!ts.isCallExpression(node) || !isRouteRegistration(node)) return;
    const path = routePath(node);
    if (path === null || !isNotificationShapedPath(path)) return;
    if (registersThroughPort(node.arguments.at(-1), file, adapters)) return;
    findings.push({
      node,
      message: `${path} receives a provider notification outside the port: register it with defineNotificationRoute (whose handler only calls a declared reconcile entry point) or, when a person's browser carries the result, defineInteractiveReturn`,
    });
  });
  return findings;
}

function located(file: ts.SourceFile, findings: readonly Finding[]): string[] {
  const ordered = [...findings].sort(
    (a, b) => a.node.getStart(file) - b.node.getStart(file)
  );
  return ordered.map(({ node, message }) => {
    const { line } = file.getLineAndCharacterOfPosition(node.getStart(file));
    return `${file.fileName}:${line + 1}: ${message} — ${GUIDE}`;
  });
}

function governed(path: string): boolean {
  return (
    isProductionSource(path) &&
    /^(apps|libs|pkgs)\/[^/]+\/src\//.test(path) &&
    !/^(apps|libs|pkgs)\/[^/]+-harness-ts\//.test(path) &&
    /\.tsx?$/.test(path)
  );
}

const RELEVANT = /defineNotificationRoute|defineInteractiveReturn|['"]hono['"]/;

function consumerViolations(
  sources: readonly PolicySource[]
): readonly string[] {
  const byPath = new Map(
    sources
      .filter((source) => governed(source.path))
      .map((source) => [source.path, source] as const)
  );
  const units = consumerUnits((path) => {
    const source = byPath.get(path);
    return source === undefined ? null : parse(source);
  });
  return [...byPath.values()]
    .filter(
      (source) =>
        /\bhandler\b/.test(source.text) && /\bon\s*:/.test(source.text)
    )
    .flatMap((source) => {
      const unit = units.unit(source.path);
      return unit === null
        ? []
        : located(unit.file, outboxConsumerObligations(source.path, units));
    });
}

export function notificationIndependenceViolations(
  sources: readonly PolicySource[]
): readonly string[] {
  const files = sources
    .filter((source) => governed(source.path) && RELEVANT.test(source.text))
    .map(parse);
  const adapters = new Set(
    files
      .filter((file) => callsPortHelper(file, 'defineNotificationRoute'))
      .map((file) => file.fileName)
  );
  return [
    ...files.flatMap((file) =>
      located(file, [
        ...(adapters.has(file.fileName)
          ? [...writeAccess(file), ...deferredObligations(file)]
          : requestHandlerObligations(file)),
        ...unportedNotificationRoutes(file, adapters),
      ])
    ),
    ...consumerViolations(sources),
  ];
}
