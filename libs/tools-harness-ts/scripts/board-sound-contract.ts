import ts from 'typescript';
import { forEachNode } from './ts-node-walk';

function isImportFrom(
  statement: ts.Statement,
  source: string
): statement is ts.ImportDeclaration {
  return (
    ts.isImportDeclaration(statement) &&
    ts.isStringLiteral(statement.moduleSpecifier) &&
    statement.moduleSpecifier.text === source
  );
}

function addImportedName(
  names: Set<string>,
  bindings: ts.NamedImportBindings | undefined,
  exported: string
): void {
  if (bindings === undefined) return;
  if (ts.isNamespaceImport(bindings)) {
    names.add(`${bindings.name.text}.${exported}`);
    return;
  }
  for (const binding of bindings.elements) {
    if ((binding.propertyName?.text ?? binding.name.text) === exported) {
      names.add(binding.name.text);
    }
  }
}

function importedNames(file: ts.SourceFile, source: string, exported: string) {
  const names = new Set<string>();
  for (const statement of file.statements) {
    if (!isImportFrom(statement, source)) continue;
    addImportedName(names, statement.importClause?.namedBindings, exported);
  }
  return names;
}

function isSilentOrDefaultLeaf(node: ts.Expression): boolean {
  return (
    node.kind === ts.SyntaxKind.FalseKeyword ||
    (ts.isIdentifier(node) && node.text === 'undefined')
  );
}

function isSilentOrDefaultExpression(node: ts.Expression): boolean {
  if (isSilentOrDefaultLeaf(node)) return true;
  return (
    ts.isConditionalExpression(node) &&
    isSilentOrDefaultLeaf(node.whenTrue) &&
    isSilentOrDefaultLeaf(node.whenFalse)
  );
}

function isChessBoardElement(
  node: ts.Node
): node is ts.JsxOpeningElement | ts.JsxSelfClosingElement {
  return ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node);
}

function soundAttributeExpression(
  attribute: ts.JsxAttributeLike
): ts.Expression | undefined {
  if (!ts.isJsxAttribute(attribute)) return undefined;
  const { initializer } = attribute;
  if (initializer === undefined || !ts.isJsxExpression(initializer)) {
    return undefined;
  }
  return initializer.expression;
}

function chessBoardSoundIsUnsound(
  node: ts.JsxOpeningElement | ts.JsxSelfClosingElement,
  file: ts.SourceFile
): boolean {
  const attributes = node.attributes.properties;
  const index = attributes.findIndex(
    (a) => ts.isJsxAttribute(a) && a.name.getText(file) === 'sound'
  );
  if (index < 0) return attributes.some(ts.isJsxSpreadAttribute);
  const attribute = attributes[index];
  const sound =
    attribute === undefined ? undefined : soundAttributeExpression(attribute);
  return (
    sound === undefined ||
    !isSilentOrDefaultExpression(sound) ||
    attributes.slice(index + 1).some(ts.isJsxSpreadAttribute)
  );
}

function soundHelperIsUnsound(node: ts.CallExpression): boolean {
  if (node.arguments.length === 0) return false;
  if (node.arguments.length !== 1) return true;
  const accessor = node.arguments[0];
  return (
    accessor === undefined ||
    !ts.isArrowFunction(accessor) ||
    ts.isBlock(accessor.body) ||
    accessor.body.kind !== ts.SyntaxKind.FalseKeyword
  );
}

export function boardSoundIssues(file: ts.SourceFile, path: string) {
  const boards = importedNames(
    file,
    '@pkgs/chess-board-root-client-ts/chess-board',
    'ChessBoard'
  );
  const helpers = importedNames(
    file,
    '@pkgs/chess-board-root-client-ts/chess-board-sounds',
    'createChessBoardSounds'
  );
  const issues: string[] = [];
  forEachNode(file, (node) => {
    if (
      isChessBoardElement(node) &&
      boards.has(node.tagName.getText(file)) &&
      chessBoardSoundIsUnsound(node, file)
    ) {
      issues.push(
        `${path}: ChessBoard follows app sounds automatically — omit sound or pass sound={false} to stay silent`
      );
    }
    if (
      ts.isCallExpression(node) &&
      helpers.has(node.expression.getText(file)) &&
      soundHelperIsUnsound(node)
    ) {
      issues.push(
        `${path}: board sound helper follows app sounds automatically — pass no argument or () => false to stay silent`
      );
    }
  });
  return issues;
}
