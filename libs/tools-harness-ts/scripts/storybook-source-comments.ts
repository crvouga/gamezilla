import ts from 'typescript';

function exported(node: ts.Node): boolean {
  return (
    ts.canHaveModifiers(node) &&
    ts
      .getModifiers(node)
      ?.some((item) => item.kind === ts.SyntaxKind.ExportKeyword) === true
  );
}

function rendersJsx(node: ts.Node): boolean {
  if (
    ts.isJsxElement(node) ||
    ts.isJsxSelfClosingElement(node) ||
    ts.isJsxFragment(node)
  )
    return true;
  return (
    ts.forEachChild(node, (child) => rendersJsx(child) || undefined) === true
  );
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
  function include(node: ts.Node): void {
    if (ts.isPropertySignature(node)) return;
    if (ts.isTypeReferenceNode(node) && ts.isIdentifier(node.typeName)) {
      const name = node.typeName.text;
      if (names.has(name)) return;
      names.add(name);
      const declaration = types.get(name);
      if (declaration) include(declaration);
    }
    ts.forEachChild(node, include);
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

export function isStorybookDocumentation(path: string, doc: ts.JSDoc): boolean {
  const owner = doc.parent;
  if (!/^(?:pkgs|libs)\/[^/]+-(?:client|shared)-ts\/src\//.test(path))
    return false;
  if (path.endsWith('.stories.tsx')) return storyExport(owner);
  if (path.endsWith('.example.tsx')) return false;
  if (component(owner)) return path.endsWith('.tsx');
  if (!ts.isPropertySignature(owner)) return false;
  let declaration: ts.Node = owner.parent;
  while (ts.isTypeNode(declaration)) declaration = declaration.parent;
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
