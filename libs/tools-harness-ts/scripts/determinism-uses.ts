import ts from 'typescript';
import {
  type Capability,
  GLOBAL_OBJECTS,
  GLOBAL_RULES,
  LOCAL_TIME_METHODS,
  LOCALE_METHODS,
  MODULE_ALIASES,
  MODULE_RULES,
  matchRule,
  SAFE_PATHS,
} from './determinism-catalog';

export type CapabilityUse = {
  readonly path: string;
  readonly capability: Capability;
  readonly line: number;
  readonly what: string;
};

type SourceFile = { readonly path: string; readonly text: string };

const MAX_ALIAS_DEPTH = 8;
const MAX_RESOLVE_STEPS = 4096;
const MAX_WRAPPER_CHAIN = 4096;
const MAX_SYNTAX_NODES = 1 << 24;
const BROWSER_HOSTS: ReadonlySet<string> = new Set([
  'window',
  'self',
  'frames',
]);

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

function unwrap(node: ts.Expression): ts.Expression {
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

function literalText(node: ts.Node | undefined): string | undefined {
  return node !== undefined && ts.isStringLiteralLike(node)
    ? node.text
    : undefined;
}

function join(base: string, name: string): string {
  return base === '' ? name : `${base}.${name}`;
}

type Resolver = {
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

function isModuleLoader(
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

function dateCallArgs(node: ts.Node): number | undefined {
  const parent = node.parent;
  if (
    (ts.isNewExpression(parent) || ts.isCallExpression(parent)) &&
    parent.expression === node
  )
    return parent.arguments?.length ?? 0;
  return undefined;
}

function dateCallUse(
  node: ts.Expression,
  args: number | undefined
): [Capability, string] | undefined {
  const constructed = ts.isNewExpression(node.parent);
  if (args === undefined) return ['clock', 'Date used as a value'];
  if (args === 0) return ['clock', constructed ? 'new Date()' : 'Date()'];
  if (args >= 2 && constructed)
    return ['locale', 'new Date(year, month, …) reads the local time zone'];
  return constructed ? undefined : ['clock', 'Date(value) renders the clock'];
}

function dateUse(node: ts.Expression): [Capability, string] | undefined {
  const parent = node.parent;
  if (ts.isPropertyAccessExpression(parent) && parent.expression === node)
    return undefined;
  if (ts.isElementAccessExpression(parent) && parent.expression === node)
    return ['clock', 'Date[computed]'];
  if (
    ts.isBinaryExpression(parent) &&
    parent.operatorToken.kind === ts.SyntaxKind.InstanceOfKeyword
  )
    return undefined;
  return dateCallUse(node, dateCallArgs(node));
}

function isUndefinedLiteral(node: ts.Expression | undefined): boolean {
  if (node === undefined) return false;
  const inner = unwrap(node);
  return ts.isIdentifier(inner) && inner.text === 'undefined';
}

function hasTimeZone(argument: ts.Expression | undefined): boolean {
  if (argument === undefined) return false;
  const options = unwrap(argument);
  if (!ts.isObjectLiteralExpression(options))
    return !isUndefinedLiteral(options);
  return options.properties.some(
    (property) =>
      ts.isSpreadAssignment(property) ||
      (property.name !== undefined &&
        (ts.isIdentifier(property.name) || ts.isStringLiteral(property.name)) &&
        property.name.text === 'timeZone')
  );
}

function intlUse(
  path: string,
  call: ts.CallExpression | ts.NewExpression
): string | undefined {
  const args = call.arguments ?? [];
  if (!path.startsWith('Intl.')) return undefined;
  const member = path.slice('Intl.'.length);
  if (member === 'DateTimeFormat')
    return hasTimeZone(args[1])
      ? undefined
      : 'Intl.DateTimeFormat without an explicit locale and timeZone';
  if (/^(getCanonicalLocales|supportedValuesOf)$/.test(member))
    return undefined;
  return args.length === 0 || isUndefinedLiteral(args[0])
    ? `Intl.${member} without an explicit locale`
    : undefined;
}

function missingLocale(
  call: ts.CallExpression,
  method: string,
  needed: number
): boolean {
  return (
    call.arguments.length < needed ||
    isUndefinedLiteral(call.arguments[0]) ||
    (needed === 2 &&
      method.startsWith('toLocale') &&
      !hasTimeZone(call.arguments[1]))
  );
}

function localeMethodUse(call: ts.CallExpression): string | undefined {
  const callee = unwrap(call.expression);
  if (!ts.isPropertyAccessExpression(callee)) return undefined;
  const method = callee.name.text;
  if (LOCAL_TIME_METHODS.has(method))
    return `${method}() reads the local time zone — use the UTC variant`;
  const needed = LOCALE_METHODS.get(method);
  if (needed === undefined || !missingLocale(call, method, needed))
    return undefined;
  return method === 'localeCompare' || method.endsWith('Case')
    ? `${method}() without an explicit locale`
    : `${method}() without an explicit locale and timeZone`;
}

const DYNAMIC_CALLEES: ReadonlySet<string> = new Set(['eval', 'Function']);

function dynamicCodeUse(
  call: ts.CallExpression | ts.NewExpression,
  resolver: Resolver
): string | undefined {
  const path = resolvePath(call.expression, resolver);
  if (path !== undefined && DYNAMIC_CALLEES.has(path))
    return `${path}() compiles code at runtime`;
  if (!ts.isCallExpression(call)) return undefined;
  const callee = unwrap(call.expression);
  if (!isModuleLoader(callee, resolver.checker)) return undefined;
  if (call.arguments[0] === undefined) return undefined;
  return literalText(call.arguments[0]) === undefined
    ? 'a computed module specifier hides the dependency'
    : undefined;
}

type Collector = {
  readonly add: (node: ts.Node, capability: Capability, what: string) => void;
  readonly resolver: Resolver;
};

function visitCall(
  node: ts.CallExpression | ts.NewExpression,
  collector: Collector
): void {
  const dynamicCode = dynamicCodeUse(node, collector.resolver);
  if (dynamicCode !== undefined) collector.add(node, 'dynamic', dynamicCode);
  const path = resolvePath(node.expression, collector.resolver);
  const intl = path === undefined ? undefined : intlUse(path, node);
  if (intl !== undefined) collector.add(node, 'locale', intl);
  if (ts.isCallExpression(node)) {
    const method = localeMethodUse(node);
    if (method !== undefined) collector.add(node, 'locale', method);
  }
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

function wrapperParent(node: ts.Node): ts.Node {
  const outer = outermostWrapper(node);
  return outer.parent ?? outer;
}

function wrapperChild(node: ts.Expression): ts.Node {
  return outermostWrapper(node);
}

function isExported(declaration: ts.VariableDeclaration): boolean {
  const statement = declaration.parent.parent;
  return (
    ts.isVariableStatement(statement) &&
    (ts.getCombinedModifierFlags(declaration) & ts.ModifierFlags.Export) !== 0
  );
}

function isHandedAround(node: ts.Expression): boolean {
  if (ts.isIdentifier(node) && BROWSER_HOSTS.has(node.text)) return false;
  const parent = wrapperParent(node);
  if (ts.isVariableDeclaration(parent)) return isExported(parent);
  if (ts.isTypeOfExpression(parent)) return false;
  if (ts.isBinaryExpression(parent)) {
    return !(
      parent.operatorToken.kind === ts.SyntaxKind.InstanceOfKeyword ||
      parent.operatorToken.kind === ts.SyntaxKind.EqualsEqualsEqualsToken ||
      parent.operatorToken.kind === ts.SyntaxKind.ExclamationEqualsEqualsToken
    );
  }
  if (ts.isPropertyAccessExpression(parent))
    return parent.expression !== wrapperChild(node);
  if (ts.isElementAccessExpression(parent))
    return parent.expression !== wrapperChild(node);
  return true;
}

function capabilityOfPath(path: string): Capability | undefined {
  return path.startsWith('m:')
    ? matchRule(MODULE_RULES, path.slice(2))
    : matchRule(GLOBAL_RULES, path);
}

function classifyReference(node: ts.Expression, collector: Collector): boolean {
  const path = resolvePath(node, collector.resolver);
  if (path === undefined) return false;
  if (SAFE_PATHS.has(path)) return true;
  if (path === '') {
    if (isHandedAround(node))
      collector.add(
        node,
        'dynamic',
        'the global object handed to other code carries every ambient capability'
      );
    return true;
  }
  if (path === 'Date') {
    const use = dateUse(node);
    if (use !== undefined) collector.add(node, use[0], use[1]);
    return true;
  }
  const capability = capabilityOfPath(path);
  if (capability === undefined) return false;
  collector.add(node, capability, path.replace(/^m:/, ''));
  return true;
}

function isTypeOnlyImport(node: ts.ImportDeclaration): boolean {
  const clause = node.importClause;
  if (clause === undefined) return false;
  if (clause.isTypeOnly) return true;
  const bindings = clause.namedBindings;
  return (
    clause.name === undefined &&
    bindings !== undefined &&
    ts.isNamedImports(bindings) &&
    bindings.elements.length > 0 &&
    bindings.elements.every((element) => element.isTypeOnly)
  );
}

function visitImport(node: ts.ImportDeclaration, collector: Collector): void {
  const specifier = literalText(node.moduleSpecifier);
  if (specifier === undefined || isTypeOnlyImport(node)) return;
  const bare = specifier.replace(/^node:/, '');
  const capability = MODULE_RULES.get(bare);
  if (capability !== undefined) collector.add(node, capability, specifier);
}

function isPresenceCheck(node: ts.Node): boolean {
  return (
    node.parent !== undefined &&
    ts.isTypeOfExpression(node.parent) &&
    node.parent.expression === node &&
    ts.isIdentifier(node)
  );
}

const NAMED_DECLARATIONS: readonly ((node: ts.Node) => boolean)[] = [
  ts.isVariableDeclaration,
  ts.isParameter,
  ts.isFunctionDeclaration,
  ts.isFunctionExpression,
  ts.isClassDeclaration,
  ts.isClassExpression,
  ts.isMethodDeclaration,
  ts.isPropertyDeclaration,
  ts.isPropertyAssignment,
  ts.isPropertySignature,
  ts.isMethodSignature,
  ts.isGetAccessor,
  ts.isSetAccessor,
  ts.isEnumMember,
  ts.isImportSpecifier,
  ts.isImportClause,
  ts.isNamespaceImport,
  ts.isExportSpecifier,
  ts.isLabeledStatement,
  ts.isTypeAliasDeclaration,
  ts.isInterfaceDeclaration,
  ts.isModuleDeclaration,
  ts.isNamespaceExport,
  ts.isJsxAttribute,
  ts.isJsxClosingElement,
  ts.isJsxOpeningElement,
  ts.isJsxSelfClosingElement,
];

function nameOf(node: ts.Node): unknown {
  return 'name' in node ? node.name : undefined;
}

function isDeclarationName(node: ts.Identifier): boolean {
  const parent = node.parent;
  if (ts.isPropertyAccessExpression(parent)) return parent.name === node;
  if (ts.isQualifiedName(parent)) return true;
  if (ts.isShorthandPropertyAssignment(parent)) return false;
  if (ts.isBindingElement(parent))
    return parent.name === node || parent.propertyName === node;
  return (
    NAMED_DECLARATIONS.some((isDeclaration) => isDeclaration(parent)) &&
    nameOf(parent) === node
  );
}

function referenceOf(node: ts.Node): ts.Expression | undefined {
  if (ts.isIdentifier(node)) return isDeclarationName(node) ? undefined : node;
  if (
    ts.isPropertyAccessExpression(node) ||
    ts.isElementAccessExpression(node) ||
    ts.isMetaProperty(node)
  )
    return node;
  return undefined;
}

function skipNode(node: ts.Node): boolean {
  return (
    (ts.isTypeNode(node) && !ts.isExpressionWithTypeArguments(node)) ||
    isPresenceCheck(node)
  );
}

function childrenOf(node: ts.Node): ts.Node[] {
  const children: ts.Node[] = [];
  ts.forEachChild(node, (child) => {
    children.push(child);
  });
  return children;
}

function visitNode(node: ts.Node, collector: Collector): ts.Node[] {
  if (skipNode(node)) return [];
  if (ts.isImportDeclaration(node)) visitImport(node, collector);
  if (ts.isCallExpression(node) || ts.isNewExpression(node))
    visitCall(node, collector);
  const reference = referenceOf(node);
  if (reference !== undefined && classifyReference(reference, collector))
    return [];
  return childrenOf(node);
}

function visitTree(root: ts.Node, collector: Collector): void {
  const pending: ts.Node[] = [root];
  for (let visited = 0; visited < MAX_SYNTAX_NODES; visited++) {
    const node = pending.pop();
    if (node === undefined) return;
    pending.push(...visitNode(node, collector).reverse());
  }
  throw new RangeError(
    `determinism scan visited more than ${String(MAX_SYNTAX_NODES)} syntax nodes`
  );
}

function createProgram(files: readonly SourceFile[]): ts.Program {
  const sources = new Map(files.map((file) => [file.path, file.text]));
  const options: ts.CompilerOptions = {
    noLib: true,
    noResolve: true,
    types: [],
    allowJs: true,
    jsx: ts.JsxEmit.Preserve,
    target: ts.ScriptTarget.ESNext,
  };
  const host = ts.createCompilerHost(options);
  host.getSourceFile = (name, languageVersion) => {
    const text = sources.get(name);
    return text === undefined
      ? undefined
      : ts.createSourceFile(name, text, languageVersion, true);
  };
  host.fileExists = (name) => sources.has(name);
  host.readFile = (name) => sources.get(name);
  return ts.createProgram([...sources.keys()], options, host);
}

export function capabilityUses(
  files: readonly SourceFile[]
): readonly CapabilityUse[] {
  const program = createProgram(files);
  const checker = program.getTypeChecker();
  const uses: CapabilityUse[] = [];
  for (const { path } of files) {
    const source = program.getSourceFile(path);
    if (source === undefined) continue;
    const add = (node: ts.Node, capability: Capability, what: string) => {
      const line =
        source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
      uses.push({ path, capability, line, what });
    };
    const resolver: Resolver = {
      checker,
      dynamic: (node, what) => add(node, 'dynamic', what),
    };
    visitTree(source, { add, resolver });
  }
  return uses;
}
