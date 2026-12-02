import ts from 'typescript';

export type StabilitySource = {
  readonly path: string;
  readonly text: string;
};

const PENDING_NAME = /(?:loading|reading|downloading|fetching)$/i;
const SETTLED_NAME = /(?:hydrated|paintready|loaded)$/i;
const QUERY_ENGINE_PATH = /^pkgs\/sync-engine[^/]*\//;
const QUERY_AVAILABILITY = new Set([
  'reading',
  'not_downloaded',
  'available',
  'denied',
]);
const NOT_PRODUCT_SOURCE =
  /(^|\/)(tests|stories)\/|\.(test|stories|example)\.tsx?$/;
const SWAPPING_FONT_DISPLAY =
  /font-display\s*:\s*(?:swap|auto|fallback|block)/i;

const HOLD_THE_PLACE =
  'draw a placeholder the size of what arrives (a Skeleton, or the same component with skeleton content) so the page does not move when it settles, or say why nothing can move with <AbsentWhilePending reason="…" />';

type Signal = 'pending' | 'settled' | null;
type Aliases = ReadonlyMap<string, ts.Expression>;

function unwrap(expression: ts.Expression): ts.Expression {
  let current = expression;
  while (
    ts.isParenthesizedExpression(current) ||
    ts.isNonNullExpression(current) ||
    ts.isAsExpression(current)
  )
    current = current.expression;
  return current;
}

function calleeName(expression: ts.Expression): string | null {
  const callee = ts.isCallExpression(expression)
    ? expression.expression
    : expression;
  if (ts.isIdentifier(callee)) return callee.text;
  if (ts.isPropertyAccessExpression(callee)) return callee.name.text;
  return null;
}

function bodyOf(initializer: ts.Expression): ts.Expression | null {
  const value = unwrap(initializer);
  if (ts.isArrowFunction(value) || ts.isFunctionExpression(value)) {
    if (!ts.isBlock(value.body)) return value.body;
    const last = value.body.statements.at(-1);
    return last !== undefined &&
      ts.isReturnStatement(last) &&
      last.expression !== undefined
      ? last.expression
      : null;
  }
  if (ts.isCallExpression(value) && value.arguments[0] !== undefined)
    return bodyOf(value.arguments[0]);
  return null;
}

function collectAliases(source: ts.SourceFile): Aliases {
  const aliases = new Map<string, ts.Expression>();
  const visit = (node: ts.Node): void => {
    if (
      ts.isVariableDeclaration(node) &&
      ts.isIdentifier(node.name) &&
      node.initializer !== undefined
    ) {
      const body = bodyOf(node.initializer);
      if (body !== null) aliases.set(node.name.text, body);
    }
    if (
      ts.isFunctionDeclaration(node) &&
      node.name !== undefined &&
      node.body !== undefined
    ) {
      const last = node.body.statements.at(-1);
      if (
        last !== undefined &&
        ts.isReturnStatement(last) &&
        last.expression !== undefined
      )
        aliases.set(node.name.text, last.expression);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return aliases;
}

function flip(signal: Signal): Signal {
  if (signal === 'pending') return 'settled';
  if (signal === 'settled') return 'pending';
  return null;
}

function signalOf(
  expression: ts.Expression,
  aliases: Aliases,
  seen: ReadonlySet<string> = new Set()
): Signal {
  const inner = unwrap(expression);
  if (
    ts.isPrefixUnaryExpression(inner) &&
    inner.operator === ts.SyntaxKind.ExclamationToken
  )
    return flip(signalOf(inner.operand, aliases, seen));
  if (ts.isBinaryExpression(inner)) {
    const operator = inner.operatorToken.kind;
    if (
      operator === ts.SyntaxKind.AmpersandAmpersandToken ||
      operator === ts.SyntaxKind.BarBarToken
    ) {
      const left = signalOf(inner.left, aliases, seen);
      return left ?? signalOf(inner.right, aliases, seen);
    }
    return null;
  }
  const name = calleeName(inner);
  if (name === null) return null;
  if (PENDING_NAME.test(name)) return 'pending';
  if (SETTLED_NAME.test(name)) return 'settled';
  const aliased = aliases.get(name);
  if (aliased === undefined || seen.has(name)) return null;
  return signalOf(aliased, aliases, new Set([...seen, name]));
}

function terms(
  expression: ts.Expression,
  operator: ts.SyntaxKind
): readonly ts.Expression[] {
  const inner = unwrap(expression);
  if (ts.isBinaryExpression(inner) && inner.operatorToken.kind === operator)
    return [...terms(inner.left, operator), ...terms(inner.right, operator)];
  return [inner];
}

function gatesOnSettled(condition: ts.Expression, aliases: Aliases): boolean {
  return terms(condition, ts.SyntaxKind.AmpersandAmpersandToken).some(
    (term) => signalOf(term, aliases) === 'settled'
  );
}

function gatesOnPending(condition: ts.Expression, aliases: Aliases): boolean {
  return terms(condition, ts.SyntaxKind.BarBarToken).some(
    (term) => signalOf(term, aliases) === 'pending'
  );
}

function isNothing(expression: ts.Expression): boolean {
  const value = unwrap(expression);
  if (value.kind === ts.SyntaxKind.NullKeyword) return true;
  if (ts.isIdentifier(value))
    return value.text === 'undefined' || value.text === 'null';
  if (ts.isStringLiteral(value) || ts.isNoSubstitutionTemplateLiteral(value))
    return value.text === '';
  if (ts.isJsxFragment(value)) return value.children.length === 0;
  return ts.isArrayLiteralExpression(value) && value.elements.length === 0;
}

function isMarkup(expression: ts.Expression): boolean {
  const value = unwrap(expression);
  return (
    ts.isJsxElement(value) ||
    ts.isJsxSelfClosingElement(value) ||
    ts.isJsxFragment(value)
  );
}

function jsxAttribute(
  attributes: ts.JsxAttributes,
  name: string
): ts.JsxAttribute | undefined {
  return attributes.properties.find(
    (property): property is ts.JsxAttribute =>
      ts.isJsxAttribute(property) && property.name.getText() === name
  );
}

function attributeExpression(
  attribute: ts.JsxAttribute | undefined
): ts.Expression | undefined {
  const initializer = attribute?.initializer;
  if (initializer === undefined) return undefined;
  if (ts.isStringLiteral(initializer)) return initializer;
  return ts.isJsxExpression(initializer) ? initializer.expression : undefined;
}

function fallbackDrawsNothing(attributes: ts.JsxAttributes): boolean {
  const fallback = jsxAttribute(attributes, 'fallback');
  if (fallback === undefined) return true;
  const written = attributeExpression(fallback);
  return written === undefined || isNothing(written);
}

function openingElement(
  node: ts.JsxElement | ts.JsxSelfClosingElement
): ts.JsxOpeningLikeElement {
  return ts.isJsxElement(node) ? node.openingElement : node;
}

function lineOf(source: ts.SourceFile, node: ts.Node): number {
  return source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
}

type Context = {
  readonly source: ts.SourceFile;
  readonly path: string;
  readonly aliases: Aliases;
};

function report(context: Context, node: ts.Node, what: string): string {
  return `${context.path}:${lineOf(context.source, node)}: ${what} while its data is pending, so everything after it jumps when it settles — ${HOLD_THE_PLACE}`;
}

function showViolation(
  context: Context,
  node: ts.JsxElement | ts.JsxSelfClosingElement
): string | null {
  const opening = openingElement(node);
  if (opening.tagName.getText() !== 'Show') return null;
  const when = attributeExpression(jsxAttribute(opening.attributes, 'when'));
  if (when === undefined || !gatesOnSettled(when, context.aliases)) return null;
  if (!fallbackDrawsNothing(opening.attributes)) return null;
  return report(context, node, '<Show> draws nothing');
}

function conditionalViolation(
  context: Context,
  node: ts.ConditionalExpression
): string | null {
  const { aliases } = context;
  const pending = gatesOnPending(node.condition, aliases);
  const settled = gatesOnSettled(node.condition, aliases);
  const nothingWhilePending =
    (pending && isNothing(node.whenTrue) && isMarkup(node.whenFalse)) ||
    (settled && isNothing(node.whenFalse) && isMarkup(node.whenTrue));
  return nothingWhilePending
    ? report(context, node, 'a conditional draws nothing')
    : null;
}

function andViolation(
  context: Context,
  node: ts.BinaryExpression
): string | null {
  if (node.operatorToken.kind !== ts.SyntaxKind.AmpersandAmpersandToken)
    return null;
  if (!gatesOnSettled(node.left, context.aliases) || !isMarkup(node.right))
    return null;
  return report(context, node, '`&&` draws nothing');
}

function isFunctionLike(node: ts.Node): boolean {
  return (
    ts.isFunctionDeclaration(node) ||
    ts.isFunctionExpression(node) ||
    ts.isArrowFunction(node)
  );
}

function returnsMarkup(owner: ts.Node): boolean {
  let found = false;
  const visit = (child: ts.Node): void => {
    if (found) return;
    if (ts.isJsxElement(child) || ts.isJsxSelfClosingElement(child)) {
      found = true;
      return;
    }
    if (child !== owner && isFunctionLike(child)) return;
    ts.forEachChild(child, visit);
  };
  visit(owner);
  return found;
}

function enclosingFunction(node: ts.Node): ts.Node | null {
  for (let at = node.parent; at !== undefined; at = at.parent)
    if (isFunctionLike(at)) return at;
  return null;
}

function soleStatement(statement: ts.Statement): ts.Statement | undefined {
  return ts.isBlock(statement) && statement.statements.length === 1
    ? statement.statements[0]
    : statement;
}

function earlyReturnViolation(
  context: Context,
  node: ts.IfStatement
): string | null {
  if (
    node.elseStatement !== undefined ||
    !gatesOnPending(node.expression, context.aliases)
  )
    return null;
  const returned = soleStatement(node.thenStatement);
  if (returned === undefined || !ts.isReturnStatement(returned)) return null;
  if (returned.expression === undefined || !isNothing(returned.expression))
    return null;
  const owner = enclosingFunction(node);
  if (owner === null || !returnsMarkup(owner)) return null;
  return report(context, node, 'a component returns nothing');
}

function queryStateViolation(
  context: Context,
  node: ts.BinaryExpression
): string | null {
  if (QUERY_ENGINE_PATH.test(context.path)) return null;
  const operator = node.operatorToken.kind;
  if (
    operator !== ts.SyntaxKind.EqualsEqualsEqualsToken &&
    operator !== ts.SyntaxKind.ExclamationEqualsEqualsToken
  )
    return null;
  const sides = [node.left, node.right].map(unwrap);
  const reads = sides.some(
    (side) =>
      ts.isPropertyAccessExpression(side) && side.name.text === 'availability'
  );
  const names = sides.some(
    (side) => ts.isStringLiteral(side) && QUERY_AVAILABILITY.has(side.text)
  );
  if (!reads || !names) return null;
  return `${context.path}:${lineOf(context.source, node)}: a query's availability is compared by hand, which lets a view forget the state where nothing has arrived yet — read it through drawRegion (@pkgs/sync-engine-client-ts/query-region), where every state is a required entry`;
}

function nodeViolations(context: Context, node: ts.Node): readonly string[] {
  if (ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node))
    return [showViolation(context, node)].filter((line) => line !== null);
  if (ts.isConditionalExpression(node))
    return [conditionalViolation(context, node)].filter(
      (line) => line !== null
    );
  if (ts.isBinaryExpression(node))
    return [
      andViolation(context, node),
      queryStateViolation(context, node),
    ].filter((line) => line !== null);
  if (ts.isIfStatement(node))
    return [earlyReturnViolation(context, node)].filter(
      (line) => line !== null
    );
  return [];
}

function scriptKind(path: string): ts.ScriptKind {
  return path.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
}

function sourceViolations(file: StabilitySource): readonly string[] {
  const source = ts.createSourceFile(
    file.path,
    file.text,
    ts.ScriptTarget.Latest,
    true,
    scriptKind(file.path)
  );
  const context: Context = {
    source,
    path: file.path,
    aliases: collectAliases(source),
  };
  const out: string[] = [];
  const visit = (node: ts.Node): void => {
    out.push(...nodeViolations(context, node));
    ts.forEachChild(node, visit);
  };
  visit(source);
  return out;
}

function fontViolations(file: StabilitySource): readonly string[] {
  return file.text
    .split('\n')
    .flatMap((line, index) =>
      SWAPPING_FONT_DISPLAY.test(line)
        ? [
            `${file.path}:${index + 1}: a font that swaps in after first paint reflows the text it carries — use \`font-display: optional\`, which never swaps`,
          ]
        : []
    );
}

export function layoutStabilityViolations(
  files: readonly StabilitySource[]
): readonly string[] {
  return files
    .filter((file) => !NOT_PRODUCT_SOURCE.test(file.path))
    .flatMap((file) =>
      file.path.endsWith('.css') ? fontViolations(file) : sourceViolations(file)
    );
}
