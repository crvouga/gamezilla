// @io-wall-ok filesystem
import { readdirSync, readFileSync } from 'node:fs';
import { join, posix } from 'node:path';
import { boundedWalk } from '@pkgs/async-root-shared-ts/bounded-iteration';
import { slashPath } from '@pkgs/os-shared-ts/slash-path';
import ts from 'typescript';

export function source(path: string): ts.SourceFile {
  return ts.createSourceFile(
    path,
    readFileSync(path, 'utf8'),
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX
  );
}

const MAX_DIRECTORIES = 100_000;
const MAX_SYNTAX_NODES = 1_000_000;

type DirectoryEntry = { path: string; directory: boolean };

function directoryEntries(dir: string): DirectoryEntry[] {
  return readdirSync(dir, { withFileTypes: true })
    .filter(
      (entry) => !entry.name.startsWith('.') && entry.name !== 'node_modules'
    )
    .map((entry) => ({
      path: slashPath(join(dir, entry.name)),
      directory: entry.isDirectory(),
    }));
}

export function files(dir: string): string[] {
  const found: string[] = [];
  const pending = [dir];
  for (let visited = 0; visited < MAX_DIRECTORIES; visited++) {
    const directory = pending.pop();
    if (directory === undefined) return found.sort();
    for (const entry of directoryEntries(directory)) {
      if (entry.directory) pending.push(entry.path);
      else found.push(entry.path);
    }
  }
  throw new RangeError(
    `files: more than ${MAX_DIRECTORIES} directories under ${dir}`
  );
}

type ImportedName = { name: string; module: string };

function namedImportEntries(
  bindings: ts.NamedImportBindings | undefined,
  module: string
): ImportedName[] {
  if (!bindings || !ts.isNamedImports(bindings)) return [];
  return bindings.elements
    .filter((element) => !element.isTypeOnly)
    .map((element) => ({
      name: element.propertyName?.text ?? element.name.text,
      module,
    }));
}

function importDeclarationEntries(
  node: ts.ImportDeclaration,
  module: string
): ImportedName[] {
  if (
    /storybook|\.(stories|example)(?:\.[cm]?tsx?)?$|\/fixtures\//.test(module)
  )
    return [{ name: '*', module }];
  if (node.importClause?.isTypeOnly) return [];
  const bindings = node.importClause?.namedBindings;
  if (!node.importClause || (bindings && ts.isNamespaceImport(bindings)))
    return [{ name: '*', module }];
  const named = namedImportEntries(bindings, module);
  return node.importClause.name
    ? [{ name: 'default', module }, ...named]
    : named;
}

export function imports(file: ts.SourceFile): ImportedName[] {
  return file.statements.flatMap((node) => {
    if (
      !ts.isImportDeclaration(node) ||
      !ts.isStringLiteral(node.moduleSpecifier)
    )
      return [];
    return importDeclarationEntries(node, node.moduleSpecifier.text);
  });
}

function childrenOutsideFunctions(node: ts.Node): ts.Node[] {
  const children: ts.Node[] = [];
  ts.forEachChild(node, (child) => {
    if (!ts.isFunctionLike(child)) children.push(child);
  });
  return children;
}

function nodesOutsideFunctions(root: ts.Node): ts.Node[] {
  const nodes: ts.Node[] = [];
  const outcome = boundedWalk(
    [root],
    childrenOutsideFunctions,
    (node) => {
      nodes.push(node);
    },
    MAX_SYNTAX_NODES
  );
  if (!outcome.complete)
    throw new RangeError(`syntax tree exceeds ${MAX_SYNTAX_NODES} nodes`);
  return nodes;
}

function isJsxNode(node: ts.Node): boolean {
  return (
    ts.isJsxElement(node) ||
    ts.isJsxSelfClosingElement(node) ||
    ts.isJsxFragment(node)
  );
}

function rendersJsx(body: ts.Node): boolean {
  return nodesOutsideFunctions(body).some(isJsxNode);
}

function isComponentName(name: string): boolean {
  return /^[A-Z]/.test(name);
}

function returnsOrRendersJsx(
  file: ts.SourceFile,
  type: ts.TypeNode | undefined,
  body: ts.Node
): boolean {
  return (
    type?.getText(file).includes('JSX.Element') === true || rendersJsx(body)
  );
}

function functionDeclarationComponent(
  node: ts.Statement,
  file: ts.SourceFile
): string[] {
  if (!ts.isFunctionDeclaration(node) || !node.name || !node.body) return [];
  const name = node.name.text;
  return isComponentName(name) &&
    returnsOrRendersJsx(file, node.type, node.body)
    ? [name]
    : [];
}

function variableComponents(
  node: ts.VariableStatement,
  file: ts.SourceFile
): string[] {
  return node.declarationList.declarations.flatMap((declaration) => {
    const value = declaration.initializer;
    if (
      !ts.isIdentifier(declaration.name) ||
      !isComponentName(declaration.name.text) ||
      !value
    )
      return [];
    if (!ts.isArrowFunction(value) && !ts.isFunctionExpression(value))
      return [];
    return returnsOrRendersJsx(file, value.type, value.body)
      ? [declaration.name.text]
      : [];
  });
}

function isExported(node: ts.Statement): boolean {
  return (
    ts.canHaveModifiers(node) &&
    (ts
      .getModifiers(node)
      ?.some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword) ??
      false)
  );
}

export function components(file: ts.SourceFile): string[] {
  return file.statements
    .filter(isExported)
    .flatMap((node) =>
      ts.isVariableStatement(node)
        ? variableComponents(node, file)
        : functionDeclarationComponent(node, file)
    );
}
export function componentModule(path: string): string | null {
  if (/\.(stories|example)\.tsx$/.test(path) || path.includes('/storybook/'))
    return null;
  const match =
    /^(pkgs|libs)\/([^/]+-client-ts)\/src\/(.+?)(?:\.[cm]?tsx?)?$/.exec(path);
  if (!match || match[2] === 'harness-console-client-ts') return null;
  const modulePath = match[3];
  if (modulePath === undefined) throw new Error(`No module path in ${path}`);
  const segments = modulePath.split('/');
  const module =
    segments.length === 2 &&
    (segments[0] === segments[1] || segments[1] === 'index')
      ? segments[0]
      : modulePath;
  return `@${match[1]}/${match[2]}/${module}`;
}

export function resolveComponentImport(
  path: string,
  specifier: string
): string {
  if (!specifier.startsWith('.')) return specifier;
  return (
    componentModule(
      posix.normalize(posix.join(posix.dirname(path), specifier))
    ) ?? specifier
  );
}
