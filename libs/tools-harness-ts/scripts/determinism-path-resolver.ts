import ts from 'typescript';
import { GLOBAL_OBJECTS, MODULE_ALIASES } from './determinism-catalog';

const MAX_ALIAS_DEPTH = 8;
const MAX_RESOLVE_STEPS = 4096;
const MAX_WRAPPER_CHAIN = 4096;

function moduleRoot(specifier: string): string {
  const bare = specifier.replace(/^node:/, '');
  return MODULE_ALIASES.get(bare) ?? `m:${bare}`;
}

function unwrapStep(node: ts.Expression): ts.Expression | undefined {
  if (
    ts.isParenthesizedExpression(node) ||
    ts.isAsExpression(node) ||
    ts.isNonNullExpression(node) ||
    ts.isTypeAssertionExpression(node) ||
    ts.isSatisfiesExpression(node) ||
    ts.isAwaitExpression(node)
  )
    return node.expression;
  if (
    ts.isBinaryExpression(node) &&
    node.operatorToken.kind === ts.SyntaxKind.CommaToken
  )
    return node.right;
  return undefined;
}

export function unwrap(node: ts.Expression): ts.Expression {
  let current = node;
  for (let step = 0; step < MAX_WRAPPER_CHAIN; step++) {
    const next = unwrapStep(current);
    if (next === undefined) return current;
    current = next;
  }
  throw new RangeError(
    `more than ${String(MAX_WRAPPER_CHAIN)} wrapping expressions in a row`
  );
}

export function literalText(node: ts.Node | undefined): string | undefined {
  return node !== undefined && ts.isStringLiteralLike(node)
    ? node.text
    : undefined;
}

function join(base: string, name: string): string {
  return base === '' ? name : `${base}.${name}`;
}

export type Resolver = {
  readonly checker: ts.TypeChecker;
  readonly dynamic: (node: ts.Node, what: string) => void;
};

type ElementContinuation = {
  readonly kind: 'element';
  readonly node: ts.ElementAccessExpression;
  readonly key: string | undefined;
};

type ReflectContinuation = {
  readonly kind: 'reflect';
  readonly node: ts.CallExpression;
  readonly depth: number;
  readonly first: ts.Expression | undefined;
  readonly key: string | undefined;
};

type ReflectKeyContinuation = {
  readonly kind: 'reflectKey';
  readonly node: ts.CallExpression;
  readonly key: string | undefined;
};

type Continuation =
  | { readonly kind: 'join'; readonly name: string }
  | ElementContinuation
  | ReflectContinuation
  | ReflectKeyContinuation;

type Task =
  | {
      readonly kind: 'eval';
      readonly node: ts.Expression;
      readonly depth: number;
    }
  | {
      readonly kind: 'binding';
      readonly element: ts.BindingElement;
      readonly depth: number;
    }
  | { readonly kind: 'then'; readonly continuation: Continuation };

type Machine = {
  readonly resolver: Resolver;
  readonly tasks: Task[];
  readonly values: (string | undefined)[];
};

export function isModuleLoader(
  callee: ts.Expression,
  checker: ts.TypeChecker
): boolean {
  if (callee.kind === ts.SyntaxKind.ImportKeyword) return true;
  return (
    ts.isIdentifier(callee) &&
    callee.text === 'require' &&
    checker.getSymbolAtLocation(callee) === undefined
  );
}

function moduleRootOf(argument: ts.Node | undefined): string | undefined {
  const specifier = literalText(argument);
  return specifier === undefined ? undefined : moduleRoot(specifier);
}

function importedPath(declaration: ts.Declaration): string | undefined {
  const importDeclaration = ts.findAncestor(
    declaration,
    ts.isImportDeclaration
  );
  const specifier = literalText(importDeclaration?.moduleSpecifier);
  if (specifier === undefined) return undefined;
  if (ts.isImportSpecifier(declaration)) {
    const exported = (declaration.propertyName ?? declaration.name).text;
    return join(moduleRoot(specifier), exported);
  }
  return moduleRoot(specifier);
}

function joinValue(base: string | undefined, name: string): string | undefined {
  return base === undefined ? undefined : join(base, name);
}

type KeyedSite = {
  readonly resolver: Resolver;
  readonly node: ts.Node;
  readonly dynamicWhat: string;
};

function keyedValue(
  site: KeyedSite,
  base: string | undefined,
  key: string | undefined
): string | undefined {
  if (base === undefined) return undefined;
  if (key !== undefined) return join(base, key);
  if (base === '') site.resolver.dynamic(site.node, site.dynamicWhat);
  return undefined;
}

function push(machine: Machine, value: string | undefined): void {
  machine.values.push(value);
}

function defer(machine: Machine, continuation: Continuation, task: Task): void {
  machine.tasks.push({ kind: 'then', continuation }, task);
}

function deferEval(
  machine: Machine,
  continuation: Continuation,
  node: ts.Expression,
  depth: number
): void {
  defer(machine, continuation, { kind: 'eval', node, depth });
}

function evalNode(machine: Machine, node: ts.Expression, depth: number): void {
  if (depth > MAX_ALIAS_DEPTH) {
    push(machine, undefined);
    return;
  }
  const expression = unwrap(node);
  if (ts.isIdentifier(expression)) identifierStep(machine, expression, depth);
  else if (ts.isPropertyAccessExpression(expression))
    deferEval(
      machine,
      { kind: 'join', name: expression.name.text },
      expression.expression,
      depth + 1
    );
  else if (ts.isElementAccessExpression(expression))
    deferEval(
      machine,
      {
        kind: 'element',
        node: expression,
        key: literalText(expression.argumentExpression),
      },
      expression.expression,
      depth + 1
    );
  else if (ts.isCallExpression(expression))
    callStep(machine, expression, depth);
  else push(machine, ts.isMetaProperty(expression) ? 'import.meta' : undefined);
}

function identifierStep(
  machine: Machine,
  node: ts.Identifier,
  depth: number
): void {
  const symbol = machine.resolver.checker.getSymbolAtLocation(node);
  const declaration = symbol?.declarations?.[0];
  if (declaration !== undefined) {
    declarationStep(machine, declaration, depth);
    return;
  }
  push(machine, GLOBAL_OBJECTS.has(node.text) ? '' : node.text);
}

function declarationStep(
  machine: Machine,
  declaration: ts.Declaration,
  depth: number
): void {
  if (ts.isVariableDeclaration(declaration)) {
    const initializer = declaration.initializer;
    if (initializer === undefined) push(machine, undefined);
    else
      machine.tasks.push({ kind: 'eval', node: initializer, depth: depth + 1 });
    return;
  }
  if (ts.isBindingElement(declaration)) {
    machine.tasks.push({ kind: 'binding', element: declaration, depth });
    return;
  }
  push(machine, importedPath(declaration));
}

function bindingStep(
  machine: Machine,
  element: ts.BindingElement,
  depth: number
): void {
  const pattern = element.parent;
  const key = element.propertyName ?? element.name;
  const name = ts.isIdentifier(key) ? key.text : literalText(key);
  const owner = pattern.parent;
  if (!ts.isObjectBindingPattern(pattern) || name === undefined) {
    push(machine, undefined);
    return;
  }
  if (ts.isBindingElement(owner)) {
    defer(
      machine,
      { kind: 'join', name },
      { kind: 'binding', element: owner, depth: depth + 1 }
    );
    return;
  }
  if (!ts.isVariableDeclaration(owner) || owner.initializer === undefined) {
    push(machine, undefined);
    return;
  }
  deferEval(machine, { kind: 'join', name }, owner.initializer, depth + 1);
}

function callStep(
  machine: Machine,
  call: ts.CallExpression,
  depth: number
): void {
  const callee = unwrap(call.expression);
  if (isModuleLoader(callee, machine.resolver.checker)) {
    push(machine, moduleRootOf(call.arguments[0]));
    return;
  }
  deferEval(
    machine,
    {
      kind: 'reflect',
      node: call,
      depth,
      first: call.arguments[0],
      key: literalText(call.arguments[1]),
    },
    callee,
    depth + 1
  );
}

function reflectGuard(
  machine: Machine,
  continuation: ReflectContinuation,
  callee: string | undefined
): void {
  if (callee !== 'Reflect.get' || continuation.first === undefined) {
    push(machine, undefined);
    return;
  }
  deferEval(
    machine,
    { kind: 'reflectKey', node: continuation.node, key: continuation.key },
    continuation.first,
    continuation.depth + 1
  );
}

function applyContinuation(
  machine: Machine,
  continuation: Continuation,
  value: string | undefined
): void {
  const { resolver } = machine;
  if (continuation.kind === 'join') {
    push(machine, joinValue(value, continuation.name));
  } else if (continuation.kind === 'element') {
    const site = {
      resolver,
      node: continuation.node,
      dynamicWhat: 'computed access on the global object',
    };
    push(machine, keyedValue(site, value, continuation.key));
  } else if (continuation.kind === 'reflect') {
    reflectGuard(machine, continuation, value);
  } else {
    const site = {
      resolver,
      node: continuation.node,
      dynamicWhat: 'Reflect.get on the global object',
    };
    push(machine, keyedValue(site, value, continuation.key));
  }
}

function runTask(machine: Machine, task: Task): void {
  if (task.kind === 'eval') evalNode(machine, task.node, task.depth);
  else if (task.kind === 'binding')
    bindingStep(machine, task.element, task.depth);
  else applyContinuation(machine, task.continuation, machine.values.pop());
}

export function resolvePath(
  expression: ts.Expression,
  resolver: Resolver,
  depth = 0
): string | undefined {
  const machine: Machine = {
    resolver,
    tasks: [{ kind: 'eval', node: expression, depth }],
    values: [],
  };
  for (let step = 0; step < MAX_RESOLVE_STEPS; step++) {
    const task = machine.tasks.pop();
    if (task === undefined) return machine.values.pop();
    runTask(machine, task);
  }
  throw new RangeError(
    `path resolution took more than ${String(MAX_RESOLVE_STEPS)} steps`
  );
}

function isWrapper(node: ts.Node): boolean {
  return (
    ts.isParenthesizedExpression(node) ||
    ts.isAsExpression(node) ||
    ts.isNonNullExpression(node) ||
    ts.isTypeAssertionExpression(node) ||
    ts.isSatisfiesExpression(node)
  );
}

function outermostWrapper(node: ts.Node): ts.Node {
  let current = node;
  for (let step = 0; step < MAX_WRAPPER_CHAIN; step++) {
    const parent = current.parent;
    if (parent === undefined || !isWrapper(parent)) return current;
    current = parent;
  }
  throw new RangeError(
    `more than ${String(MAX_WRAPPER_CHAIN)} wrapping expressions in a row`
  );
}

export function wrapperParent(node: ts.Node): ts.Node {
  const outer = outermostWrapper(node);
  return outer.parent ?? outer;
}

export function wrapperChild(node: ts.Expression): ts.Node {
  return outermostWrapper(node);
}
