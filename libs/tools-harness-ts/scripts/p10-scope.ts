import ts from 'typescript';

export type Definition =
  | ts.FunctionDeclaration
  | ts.FunctionExpression
  | ts.ArrowFunction
  | ts.MethodDeclaration;

export type Binding =
  | { readonly kind: 'function'; readonly node: Definition }
  | { readonly kind: 'other' };

type Scope = ReadonlyMap<string, Binding>;

export function asDefinition(
  node: ts.Node | undefined
): Definition | undefined {
  if (node === undefined) return undefined;
  if (ts.isFunctionExpression(node) || ts.isArrowFunction(node)) return node;
  if (ts.isFunctionDeclaration(node) && node.body !== undefined) return node;
  if (ts.isMethodDeclaration(node) && node.body !== undefined) return node;
  return undefined;
}

function bindingNames(name: ts.BindingName): readonly string[] {
  const names: string[] = [];
  const pending: ts.BindingName[] = [name];
  for (let steps = 0; steps < 4096; steps++) {
    const next = pending.pop();
    if (next === undefined) return names;
    if (ts.isIdentifier(next)) {
      names.push(next.text);
      continue;
    }
    for (const element of next.elements) {
      if (ts.isBindingElement(element)) pending.push(element.name);
    }
  }
  return names;
}

function declareVariables(
  scope: Map<string, Binding>,
  list: ts.VariableDeclarationList
): void {
  for (const declaration of list.declarations) {
    const fn = ts.isIdentifier(declaration.name)
      ? asDefinition(declaration.initializer)
      : undefined;
    for (const name of bindingNames(declaration.name))
      scope.set(
        name,
        fn === undefined ? { kind: 'other' } : { kind: 'function', node: fn }
      );
  }
}

function declareStatement(
  scope: Map<string, Binding>,
  statement: ts.Node
): void {
  if (ts.isFunctionDeclaration(statement) && statement.name !== undefined) {
    const fn = asDefinition(statement);
    scope.set(
      statement.name.text,
      fn === undefined ? { kind: 'other' } : { kind: 'function', node: fn }
    );
  } else if (ts.isVariableStatement(statement)) {
    declareVariables(scope, statement.declarationList);
  } else if (ts.isClassDeclaration(statement) && statement.name !== undefined) {
    scope.set(statement.name.text, { kind: 'other' });
  } else if (
    ts.isImportDeclaration(statement) ||
    ts.isEnumDeclaration(statement)
  ) {
    declareImportOrEnum(scope, statement);
  }
}

function declareImportOrEnum(
  scope: Map<string, Binding>,
  statement: ts.ImportDeclaration | ts.EnumDeclaration
): void {
  if (ts.isEnumDeclaration(statement)) {
    scope.set(statement.name.text, { kind: 'other' });
    return;
  }
  const clause = statement.importClause;
  if (clause === undefined) return;
  if (clause.name !== undefined) scope.set(clause.name.text, { kind: 'other' });
  const bindings = clause.namedBindings;
  if (bindings === undefined) return;
  if (ts.isNamespaceImport(bindings))
    scope.set(bindings.name.text, { kind: 'other' });
  else
    for (const element of bindings.elements)
      scope.set(element.name.text, { kind: 'other' });
}

function declareFunctionScope(
  scope: Map<string, Binding>,
  node: ts.Node
): void {
  if (
    ts.isFunctionExpression(node) ||
    ts.isArrowFunction(node) ||
    ts.isFunctionDeclaration(node) ||
    ts.isMethodDeclaration(node) ||
    ts.isConstructorDeclaration(node)
  ) {
    for (const parameter of node.parameters)
      for (const name of bindingNames(parameter.name))
        scope.set(name, { kind: 'other' });
  }
  if (ts.isFunctionExpression(node) && node.name !== undefined)
    scope.set(node.name.text, { kind: 'function', node });
}

function declareStatements(
  scope: Map<string, Binding>,
  node: ts.SourceFile | ts.Block | ts.ModuleBlock | ts.CaseBlock
): void {
  const statements = ts.isCaseBlock(node)
    ? node.clauses.flatMap((clause) => [...clause.statements])
    : [...node.statements];
  for (const statement of statements) declareStatement(scope, statement);
}

function declareBindingScope(scope: Map<string, Binding>, node: ts.Node): void {
  if (ts.isCatchClause(node) && node.variableDeclaration !== undefined) {
    for (const name of bindingNames(node.variableDeclaration.name))
      scope.set(name, { kind: 'other' });
    return;
  }
  const loopHeader =
    ts.isForStatement(node) ||
    ts.isForInStatement(node) ||
    ts.isForOfStatement(node);
  if (
    loopHeader &&
    node.initializer !== undefined &&
    ts.isVariableDeclarationList(node.initializer)
  ) {
    declareVariables(scope, node.initializer);
    return;
  }
  declareFunctionScope(scope, node);
}

function scopeOf(node: ts.Node): Scope | undefined {
  const scope = new Map<string, Binding>();
  if (
    ts.isSourceFile(node) ||
    ts.isBlock(node) ||
    ts.isModuleBlock(node) ||
    ts.isCaseBlock(node)
  )
    declareStatements(scope, node);
  else declareBindingScope(scope, node);
  return scope.size === 0 ? undefined : scope;
}

export type Resolver = (reference: ts.Identifier) => Binding | undefined;

export function createResolver(): Resolver {
  const cache = new Map<ts.Node, Scope | undefined>();
  const scopeFor = (node: ts.Node): Scope | undefined => {
    if (!cache.has(node)) cache.set(node, scopeOf(node));
    return cache.get(node);
  };
  return (reference) => {
    let current: ts.Node | undefined = reference.parent;
    for (let hops = 0; hops < 4096 && current !== undefined; hops++) {
      const found = scopeFor(current)?.get(reference.text);
      if (found !== undefined) return found;
      current = current.parent;
    }
    return undefined;
  };
}

const NAMING_KINDS: ReadonlySet<ts.SyntaxKind> = new Set([
  ts.SyntaxKind.VariableDeclaration,
  ts.SyntaxKind.FunctionDeclaration,
  ts.SyntaxKind.FunctionExpression,
  ts.SyntaxKind.Parameter,
  ts.SyntaxKind.MethodDeclaration,
  ts.SyntaxKind.ClassDeclaration,
  ts.SyntaxKind.ImportSpecifier,
  ts.SyntaxKind.BindingElement,
  ts.SyntaxKind.PropertySignature,
  ts.SyntaxKind.LabeledStatement,
  ts.SyntaxKind.ExportSpecifier,
  ts.SyntaxKind.MethodSignature,
  ts.SyntaxKind.EnumMember,
  ts.SyntaxKind.TypeParameter,
  ts.SyntaxKind.InterfaceDeclaration,
  ts.SyntaxKind.TypeAliasDeclaration,
  ts.SyntaxKind.ModuleDeclaration,
  ts.SyntaxKind.GetAccessor,
  ts.SyntaxKind.SetAccessor,
  ts.SyntaxKind.ClassExpression,
  ts.SyntaxKind.JsxAttribute,
  ts.SyntaxKind.NamedTupleMember,
  ts.SyntaxKind.NamespaceImport,
  ts.SyntaxKind.ImportClause,
  ts.SyntaxKind.EnumDeclaration,
]);

const TYPE_ONLY_PARENTS: ReadonlySet<ts.SyntaxKind> = new Set([
  ts.SyntaxKind.TypeReference,
  ts.SyntaxKind.TypeQuery,
]);

export function isReferenceName(node: ts.Identifier): boolean {
  const parent = node.parent;
  if (ts.isPropertyAccessExpression(parent)) return parent.expression === node;
  if (ts.isPropertyAssignment(parent) || ts.isPropertyDeclaration(parent))
    return parent.name !== node;
  if (TYPE_ONLY_PARENTS.has(parent.kind)) return false;
  const declaresName =
    NAMING_KINDS.has(parent.kind) && 'name' in parent && parent.name === node;
  return !declaresName;
}
