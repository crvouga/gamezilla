import ts from 'typescript';

function exported(node: ts.Node): boolean {
  return (
    ts.canHaveModifiers(node) &&
    ts
      .getModifiers(node)
      ?.some((item) => item.kind === ts.SyntaxKind.ExportKeyword) === true
  );
}

function isJsxNode(node: ts.Node): boolean {
  return (
    ts.isJsxElement(node) ||
    ts.isJsxSelfClosingElement(node) ||
    ts.isJsxFragment(node)
  );
}

function rendersJsx(root: ts.Node): boolean {
  const pending: ts.Node[] = [root];
  for (const node of pending) {
    if (isJsxNode(node)) return true;
    ts.forEachChild(node, (child) => {
      pending.push(child);
    });
  }
  return false;
}

function component(node: ts.Node): node is ts.FunctionDeclaration {
  return (
    ts.isFunctionDeclaration(node) &&
    exported(node) &&
    /^[A-Z]/.test(node.name?.text ?? '') &&
    (node.type?.getText().includes('JSX.Element') === true ||
      (node.body !== undefined && rendersJsx(node.body)))
  );
}

function storyExport(node: ts.Node): boolean {
  return (
    exported(node) &&
    ts.isVariableStatement(node) &&
    node.declarationList.declarations.some(
      (decl) => ts.isIdentifier(decl.name) && /^[A-Z]/.test(decl.name.text)
    )
  );
}

const componentPropTypes = new WeakMap<ts.SourceFile, Set<string>>();

function localPropTypes(file: ts.SourceFile): Set<string> {
  const cached = componentPropTypes.get(file);
  if (cached) return cached;
  const names = new Set<string>();
  const types = new Map(
    file.statements
      .filter(
        (node) =>
          ts.isTypeAliasDeclaration(node) || ts.isInterfaceDeclaration(node)
      )
      .map((node) => [node.name.text, node])
  );
  function include(root: ts.Node): void {
    const pending: ts.Node[] = [root];
    for (const node of pending) {
      if (ts.isPropertySignature(node)) continue;
      if (ts.isTypeReferenceNode(node) && ts.isIdentifier(node.typeName)) {
        const name = node.typeName.text;
        if (names.has(name)) continue;
        names.add(name);
        const declaration = types.get(name);
        if (declaration) pending.push(declaration);
      }
      ts.forEachChild(node, (child) => {
        pending.push(child);
      });
    }
  }
  for (const [name, declaration] of types) {
    if (name.endsWith('Props')) include(declaration);
  }
  for (const decl of file.statements.filter(component)) {
    const props = decl.parameters[0]?.type;
    if (props) include(props);
  }
  componentPropTypes.set(file, names);
  return names;
}

const importedPropBases = new Map([
  ['pkgs/ui-root-client-ts/src/types.ts', 'Command'],
  ['pkgs/space-ui-client-ts/src/space-shell/index.tsx', 'SpaceScreenChrome'],
  [
    'libs/game-puzzle-client-ts/src/puzzle-action-bar-items.tsx',
    'PuzzleActionBarModel',
  ],
]);

function isPropsMember(path: string, owner: ts.PropertySignature): boolean {
  const declaration = ts.findAncestor(
    owner.parent,
    (node) => !ts.isTypeNode(node)
  );
  if (declaration === undefined) return false;
  if (ts.isParameter(declaration)) return component(declaration.parent);
  if (
    !ts.isTypeAliasDeclaration(declaration) &&
    !ts.isInterfaceDeclaration(declaration)
  )
    return false;
  return (
    declaration.name.text.endsWith('Props') ||
    importedPropBases.get(path) === declaration.name.text ||
    localPropTypes(declaration.getSourceFile()).has(declaration.name.text)
  );
}

export function isStorybookDocumentation(path: string, doc: ts.JSDoc): boolean {
  const owner = doc.parent;
  if (!/^(?:pkgs|libs)\/[^/]+-(?:client|shared)-ts\/src\//.test(path))
    return false;
  if (path.endsWith('.stories.tsx')) return storyExport(owner);
  if (path.endsWith('.example.tsx')) return false;
  if (component(owner)) return path.endsWith('.tsx');
  return ts.isPropertySignature(owner) && isPropsMember(path, owner);
}
