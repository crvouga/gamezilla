// @io-wall-ok filesystem process
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { slashPath } from '@pkgs/os-shared-ts/slash-path';
import ts from 'typescript';
import { permittedBoardImport } from './board-import-contract';
import { boardSoundIssues } from './board-sound-contract';

const ROOT = resolve(process.cwd(), 'src');

function boardImport(path: string, name: string) {
  if (name.startsWith('@pkgs/chess-board')) return true;
  return slashPath(resolve(dirname(resolve(ROOT, path)), name)).includes(
    '/pkgs/chess-board'
  );
}

type ImportedModule = { readonly name: string; readonly typeOnly: boolean };

function importTypeModule(node: ts.Node): ImportedModule | undefined {
  if (
    ts.isImportTypeNode(node) &&
    ts.isLiteralTypeNode(node.argument) &&
    ts.isStringLiteral(node.argument.literal)
  )
    return { name: node.argument.literal.text, typeOnly: true };
  return undefined;
}

function importDeclarationModule(node: ts.Node): ImportedModule | undefined {
  if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier))
    return {
      name: node.moduleSpecifier.text,
      typeOnly: node.importClause?.isTypeOnly === true,
    };
  return undefined;
}

function exportDeclarationModule(node: ts.Node): ImportedModule | undefined {
  if (
    ts.isExportDeclaration(node) &&
    node.moduleSpecifier !== undefined &&
    ts.isStringLiteral(node.moduleSpecifier)
  )
    return { name: node.moduleSpecifier.text, typeOnly: node.isTypeOnly };
  return undefined;
}

function dynamicImportModule(node: ts.Node): ImportedModule | undefined {
  if (
    ts.isCallExpression(node) &&
    node.expression.kind === ts.SyntaxKind.ImportKeyword
  ) {
    const argument = node.arguments[0];
    if (argument !== undefined && ts.isStringLiteral(argument))
      return { name: argument.text, typeOnly: false };
  }
  return undefined;
}

const MODULE_REFERENCE_READERS: readonly ((
  node: ts.Node
) => ImportedModule | undefined)[] = [
  importTypeModule,
  importDeclarationModule,
  exportDeclarationModule,
  dynamicImportModule,
];

function importedModule(node: ts.Node): ImportedModule | undefined {
  for (const readReference of MODULE_REFERENCE_READERS) {
    const found = readReference(node);
    if (found !== undefined) return found;
  }
  return undefined;
}

const MAX_SYNTAX_NODES = 10_000_000;

function syntaxNodesInOrder(file: ts.SourceFile): ts.Node[] {
  const pending: ts.Node[] = [file];
  const ordered: ts.Node[] = [];
  for (let visited = 0; visited < MAX_SYNTAX_NODES; visited++) {
    const node = pending.pop();
    if (node === undefined) return ordered;
    ordered.push(node);
    const children: ts.Node[] = [];
    ts.forEachChild(node, (child) => {
      children.push(child);
    });
    pending.push(...children.reverse());
  }
  throw new RangeError(
    `${file.fileName} has more than ${MAX_SYNTAX_NODES} syntax nodes`
  );
}

function inspect(path: string) {
  const file = ts.createSourceFile(
    path,
    readFileSync(resolve(ROOT, path), 'utf8'),
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX
  );
  const issues = boardSoundIssues(file, path);
  for (const node of syntaxNodesInOrder(file)) {
    const imported = importedModule(node);
    if (
      imported !== undefined &&
      boardImport(path, imported.name) &&
      !permittedBoardImport(path, imported.typeOnly, imported.name)
    )
      issues.push(`${path}: undocumented board import ${imported.name}`);
  }
  return issues;
}

const paths = Array.from(
  new Bun.Glob('**/*.{ts,tsx}').scanSync({ cwd: ROOT }),
  slashPath
).sort();
const issues = paths.flatMap(inspect);
if (issues.length > 0) {
  console.error(issues.join('\n'));
  process.exitCode = 1;
} else {
  process.stdout.write(
    `ok: ${paths.length} Chess sources use the public board contract\n`
  );
}
