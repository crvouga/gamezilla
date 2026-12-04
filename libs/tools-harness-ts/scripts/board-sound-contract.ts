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

function preferenceBinding(
  node: ts.Node,
  factories: ReadonlySet<string>,
  file: ts.SourceFile
): string | undefined {
  if (!ts.isVariableDeclaration(node) || !ts.isIdentifier(node.name)) {
    return undefined;
  }
  const { initializer } = node;
  if (initializer === undefined || !ts.isCallExpression(initializer)) {
    return undefined;
  }
  return factories.has(initializer.expression.getText(file))
    ? node.name.text
    : undefined;
}

function preferenceNames(file: ts.SourceFile) {
  const factories = importedNames(
    file,
    '@pkgs/sounds-client-ts/solid',
    'useSoundsPreference'
  );
  const names = new Set<string>();
  forEachNode(file, (node) => {
    const name = preferenceBinding(node, factories, file);
    if (name !== undefined) names.add(name);
  });
  return names;
}

function chosenSound(
  node: ts.Expression | undefined,
  preferences: Set<string>
) {
  if (node === undefined) return false;
  if (node.kind === ts.SyntaxKind.FalseKeyword) return true;
  if (
    !ts.isPrefixUnaryExpression(node) ||
    node.operator !== ts.SyntaxKind.ExclamationToken
  )
    return false;
  const call = node.operand;
  return (
    ts.isCallExpression(call) &&
    call.arguments.length === 0 &&
    ts.isPropertyAccessExpression(call.expression) &&
    call.expression.name.text === 'muted' &&
    ts.isIdentifier(call.expression.expression) &&
    preferences.has(call.expression.expression.text)
  );
}

function isChessBoardElement(
  node: ts.Node
): node is ts.JsxOpeningElement | ts.JsxSelfClosingElement {
  return ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node);
}

function soundExpression(
  attribute: ts.JsxAttributeLike | undefined
): ts.Expression | undefined {
  if (attribute === undefined || !ts.isJsxAttribute(attribute)) {
    return undefined;
  }
  const { initializer } = attribute;
  return initializer !== undefined && ts.isJsxExpression(initializer)
    ? initializer.expression
    : undefined;
}

function chessBoardSoundIsUnsound(
  node: ts.JsxOpeningElement | ts.JsxSelfClosingElement,
  file: ts.SourceFile,
  preferences: Set<string>
): boolean {
  const attributes = node.attributes.properties;
  const index = attributes.findIndex(
    (a) => ts.isJsxAttribute(a) && a.name.getText(file) === 'sound'
  );
  const sound = soundExpression(attributes[index]);
  return (
    !chosenSound(sound, preferences) ||
    attributes.slice(index + 1).some(ts.isJsxSpreadAttribute)
  );
}

function soundHelperIsUnsound(
  node: ts.CallExpression,
  preferences: Set<string>
): boolean {
  const accessor = node.arguments[0];
  return (
    accessor === undefined ||
    !ts.isArrowFunction(accessor) ||
    ts.isBlock(accessor.body) ||
    !chosenSound(accessor.body, preferences)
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
  const preferences = preferenceNames(file);
  const issues: string[] = [];
  forEachNode(file, (node) => {
    if (
      isChessBoardElement(node) &&
      boards.has(node.tagName.getText(file)) &&
      chessBoardSoundIsUnsound(node, file, preferences)
    ) {
      issues.push(
        `${path}: ChessBoard must explicitly follow app sounds or be silent`
      );
    }
    if (
      ts.isCallExpression(node) &&
      helpers.has(node.expression.getText(file)) &&
      soundHelperIsUnsound(node, preferences)
    ) {
      issues.push(
        `${path}: board sound helper must follow app sounds or be silent`
      );
    }
  });
  return issues;
}
