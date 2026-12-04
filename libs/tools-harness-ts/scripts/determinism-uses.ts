import ts from 'typescript';
import {
  type Capability,
  GLOBAL_RULES,
  MODULE_RULES,
  matchRule,
  SAFE_PATHS,
} from './determinism-catalog';
import {
  literalText,
  type Resolver,
  resolvePath,
  wrapperChild,
  wrapperParent,
} from './determinism-path-resolver';
import {
  dateUse,
  dynamicCodeUse,
  intlUse,
  localeMethodUse,
} from './determinism-value-uses';

export type CapabilityUse = {
  readonly path: string;
  readonly capability: Capability;
  readonly line: number;
  readonly what: string;
};

type SourceFile = { readonly path: string; readonly text: string };

const MAX_SYNTAX_NODES = 1 << 24;
const BROWSER_HOSTS: ReadonlySet<string> = new Set([
  'window',
  'self',
  'frames',
]);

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
