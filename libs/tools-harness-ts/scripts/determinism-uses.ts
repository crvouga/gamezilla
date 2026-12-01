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
const BROWSER_HOSTS: ReadonlySet<string> = new Set([
  'window',
  'self',
  'frames',
]);

function moduleRoot(specifier: string): string {
  const bare = specifier.replace(/^node:/, '');
  return MODULE_ALIASES.get(bare) ?? `m:${bare}`;
}

function unwrap(node: ts.Expression): ts.Expression {
  let current = node;
  for (;;) {
    if (
      ts.isParenthesizedExpression(current) ||
      ts.isAsExpression(current) ||
      ts.isNonNullExpression(current) ||
      ts.isTypeAssertionExpression(current) ||
      ts.isSatisfiesExpression(current) ||
      ts.isAwaitExpression(current)
    ) {
      current = current.expression;
    } else if (
      ts.isBinaryExpression(current) &&
      current.operatorToken.kind === ts.SyntaxKind.CommaToken
    ) {
      current = current.right;
    } else return current;
  }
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

function bindingPath(
  element: ts.BindingElement,
  resolver: Resolver,
  depth: number
): string | undefined {
  const pattern = element.parent;
  if (!ts.isObjectBindingPattern(pattern)) return undefined;
  const key = element.propertyName ?? element.name;
  const name = ts.isIdentifier(key) ? key.text : literalText(key);
  const owner = pattern.parent;
  if (name === undefined) return undefined;
  if (ts.isBindingElement(owner)) {
    const base = bindingPath(owner, resolver, depth + 1);
    return base === undefined ? undefined : join(base, name);
  }
  if (!ts.isVariableDeclaration(owner) || owner.initializer === undefined)
    return undefined;
  const base = resolvePath(owner.initializer, resolver, depth + 1);
  return base === undefined ? undefined : join(base, name);
}

function declaredPath(
  declaration: ts.Declaration,
  resolver: Resolver,
  depth: number
): string | undefined {
  if (ts.isVariableDeclaration(declaration)) {
    return declaration.initializer === undefined
      ? undefined
      : resolvePath(declaration.initializer, resolver, depth + 1);
  }
  if (ts.isBindingElement(declaration))
    return bindingPath(declaration, resolver, depth);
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

function identifierPath(
  node: ts.Identifier,
  resolver: Resolver,
  depth: number
): string | undefined {
  const symbol = resolver.checker.getSymbolAtLocation(node);
  const declaration = symbol?.declarations?.[0];
  if (declaration !== undefined)
    return declaredPath(declaration, resolver, depth);
  return GLOBAL_OBJECTS.has(node.text) ? '' : node.text;
}

function callPath(
  node: ts.CallExpression,
  resolver: Resolver,
  depth: number
): string | undefined {
  const callee = unwrap(node.expression);
  const first = node.arguments[0];
  if (
    ts.isIdentifier(callee) &&
    callee.text === 'require' &&
    resolver.checker.getSymbolAtLocation(callee) === undefined
  )
    return moduleRootOf(first);
  if (callee.kind === ts.SyntaxKind.ImportKeyword) return moduleRootOf(first);
  const target = resolvePath(callee, resolver, depth + 1);
  if (target !== 'Reflect.get' || first === undefined) return undefined;
  const base = resolvePath(first, resolver, depth + 1);
  const key = literalText(node.arguments[1]);
  if (base === undefined) return undefined;
  if (key === undefined) {
    if (base === '') resolver.dynamic(node, 'Reflect.get on the global object');
    return undefined;
  }
  return join(base, key);
}

function moduleRootOf(argument: ts.Node | undefined): string | undefined {
  const specifier = literalText(argument);
  return specifier === undefined ? undefined : moduleRoot(specifier);
}

function elementPath(
  node: ts.ElementAccessExpression,
  resolver: Resolver,
  depth: number
): string | undefined {
  const base = resolvePath(node.expression, resolver, depth + 1);
  if (base === undefined) return undefined;
  const key = literalText(node.argumentExpression);
  if (key !== undefined) return join(base, key);
  if (base === '')
    resolver.dynamic(node, 'computed access on the global object');
  return undefined;
}

export function resolvePath(
  expression: ts.Expression,
  resolver: Resolver,
  depth = 0
): string | undefined {
  if (depth > MAX_ALIAS_DEPTH) return undefined;
  const node = unwrap(expression);
  if (ts.isIdentifier(node)) return identifierPath(node, resolver, depth);
  if (ts.isPropertyAccessExpression(node)) {
    const base = resolvePath(node.expression, resolver, depth + 1);
    return base === undefined ? undefined : join(base, node.name.text);
  }
  if (ts.isElementAccessExpression(node))
    return elementPath(node, resolver, depth);
  if (ts.isCallExpression(node)) return callPath(node, resolver, depth);
  if (ts.isMetaProperty(node)) return 'import.meta';
  return undefined;
}

function isDeclarationName(node: ts.Identifier): boolean {
  const parent = node.parent;
  if (ts.isPropertyAccessExpression(parent)) return parent.name === node;
  if (ts.isQualifiedName(parent)) return true;
  if (ts.isShorthandPropertyAssignment(parent)) return false;
  if (ts.isBindingElement(parent))
    return parent.name === node || parent.propertyName === node;
  return (
    (ts.isVariableDeclaration(parent) ||
      ts.isParameter(parent) ||
      ts.isFunctionDeclaration(parent) ||
      ts.isFunctionExpression(parent) ||
      ts.isClassDeclaration(parent) ||
      ts.isClassExpression(parent) ||
      ts.isMethodDeclaration(parent) ||
      ts.isPropertyDeclaration(parent) ||
      ts.isPropertyAssignment(parent) ||
      ts.isPropertySignature(parent) ||
      ts.isMethodSignature(parent) ||
      ts.isGetAccessor(parent) ||
      ts.isSetAccessor(parent) ||
      ts.isEnumMember(parent) ||
      ts.isImportSpecifier(parent) ||
      ts.isImportClause(parent) ||
      ts.isNamespaceImport(parent) ||
      ts.isExportSpecifier(parent) ||
      ts.isLabeledStatement(parent) ||
      ts.isTypeAliasDeclaration(parent) ||
      ts.isInterfaceDeclaration(parent) ||
      ts.isModuleDeclaration(parent) ||
      ts.isNamespaceExport(parent) ||
      ts.isJsxAttribute(parent) ||
      ts.isJsxClosingElement(parent) ||
      ts.isJsxOpeningElement(parent) ||
      ts.isJsxSelfClosingElement(parent)) &&
    (parent as { name?: ts.Node }).name === node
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
  const args = dateCallArgs(node);
  const constructed = ts.isNewExpression(parent);
  if (args === undefined) return ['clock', 'Date used as a value'];
  if (args === 0) return ['clock', constructed ? 'new Date()' : 'Date()'];
  if (args >= 2 && constructed)
    return ['locale', 'new Date(year, month, …) reads the local time zone'];
  return constructed ? undefined : ['clock', 'Date(value) renders the clock'];
}

function isUndefinedLiteral(node: ts.Expression | undefined): boolean {
  return (
    node !== undefined &&
    ts.isIdentifier(unwrap(node)) &&
    (unwrap(node) as ts.Identifier).text === 'undefined'
  );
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

function localeMethodUse(call: ts.CallExpression): string | undefined {
  const callee = unwrap(call.expression);
  if (!ts.isPropertyAccessExpression(callee)) return undefined;
  const method = callee.name.text;
  if (LOCAL_TIME_METHODS.has(method))
    return `${method}() reads the local time zone — use the UTC variant`;
  const needed = LOCALE_METHODS.get(method);
  if (needed === undefined) return undefined;
  const missing =
    call.arguments.length < needed ||
    isUndefinedLiteral(call.arguments[0]) ||
    (needed === 2 &&
      method.startsWith('toLocale') &&
      !hasTimeZone(call.arguments[1]));
  if (!missing) return undefined;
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
  const isRequire =
    ts.isIdentifier(callee) &&
    callee.text === 'require' &&
    resolver.checker.getSymbolAtLocation(callee) === undefined;
  const isImport = callee.kind === ts.SyntaxKind.ImportKeyword;
  if ((isRequire || isImport) && call.arguments[0] !== undefined) {
    return literalText(call.arguments[0]) === undefined
      ? 'a computed module specifier hides the dependency'
      : undefined;
  }
  return undefined;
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

function wrapperParent(node: ts.Node): ts.Node {
  let current: ts.Node = node;
  while (
    current.parent !== undefined &&
    (ts.isParenthesizedExpression(current.parent) ||
      ts.isAsExpression(current.parent) ||
      ts.isNonNullExpression(current.parent) ||
      ts.isTypeAssertionExpression(current.parent) ||
      ts.isSatisfiesExpression(current.parent))
  )
    current = current.parent;
  return current.parent ?? current;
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

function wrapperChild(node: ts.Expression): ts.Node {
  let current: ts.Node = node;
  while (
    current.parent !== undefined &&
    (ts.isParenthesizedExpression(current.parent) ||
      ts.isAsExpression(current.parent) ||
      ts.isNonNullExpression(current.parent) ||
      ts.isTypeAssertionExpression(current.parent) ||
      ts.isSatisfiesExpression(current.parent))
  )
    current = current.parent;
  return current;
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

function visit(node: ts.Node, collector: Collector): void {
  if (ts.isTypeNode(node) && !ts.isExpressionWithTypeArguments(node)) return;
  if (isPresenceCheck(node)) return;
  if (ts.isImportDeclaration(node)) visitImport(node, collector);
  if (ts.isCallExpression(node) || ts.isNewExpression(node))
    visitCall(node, collector);
  const reference =
    (ts.isIdentifier(node) && !isDeclarationName(node)) ||
    ts.isPropertyAccessExpression(node) ||
    ts.isElementAccessExpression(node) ||
    ts.isMetaProperty(node);
  if (reference && classifyReference(node as ts.Expression, collector)) return;
  ts.forEachChild(node, (child) => visit(child, collector));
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
    visit(source, { add, resolver });
  }
  return uses;
}
