import ts from 'typescript';
import { walkAst } from './p10-walk';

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

const STEP_LIMIT = 100_000;

type Signal = 'pending' | 'settled' | null;
type Aliases = ReadonlyMap<string, ts.Expression>;

function stepLimitError(what: string): Error {
  return new Error(`layout-stability: ${what} exceeded ${STEP_LIMIT} steps`);
}

function isTransparent(
  expression: ts.Expression
): expression is
  | ts.ParenthesizedExpression
  | ts.NonNullExpression
  | ts.AsExpression {
  return (
    ts.isParenthesizedExpression(expression) ||
    ts.isNonNullExpression(expression) ||
    ts.isAsExpression(expression)
  );
}

function unwrap(expression: ts.Expression): ts.Expression {
  let current = expression;
  for (let depth = 0; depth < STEP_LIMIT; depth++) {
    if (!isTransparent(current)) return current;
    current = current.expression;
  }
  throw stepLimitError('unwrap');
}

function calleeName(expression: ts.Expression): string | null {
  const callee = ts.isCallExpression(expression)
    ? expression.expression
    : expression;
  if (ts.isIdentifier(callee)) return callee.text;
  if (ts.isPropertyAccessExpression(callee)) return callee.name.text;
  return null;
}

function returnedExpression(
  statements: readonly ts.Statement[]
): ts.Expression | null {
  const last = statements.at(-1);
  return last !== undefined &&
    ts.isReturnStatement(last) &&
    last.expression !== undefined
    ? last.expression
    : null;
}

function functionBody(value: ts.Expression): ts.Expression | null {
  if (!ts.isArrowFunction(value) && !ts.isFunctionExpression(value))
    return null;
  if (!ts.isBlock(value.body)) return value.body;
  return returnedExpression(value.body.statements);
}

function wrappedArgument(value: ts.Expression): ts.Expression | undefined {
  return ts.isCallExpression(value) ? value.arguments[0] : undefined;
}

function bodyOf(initializer: ts.Expression): ts.Expression | null {
  let value = unwrap(initializer);
  for (let depth = 0; depth < STEP_LIMIT; depth++) {
    const wrapped = wrappedArgument(value);
    if (wrapped === undefined) return functionBody(value);
    value = unwrap(wrapped);
  }
  throw stepLimitError('bodyOf');
}

function recordAlias(node: ts.Node, aliases: Map<string, ts.Expression>): void {
  if (
    ts.isVariableDeclaration(node) &&
    ts.isIdentifier(node.name) &&
    node.initializer !== undefined
  ) {
    const body = bodyOf(node.initializer);
    if (body !== null) aliases.set(node.name.text, body);
    return;
  }
  if (
    ts.isFunctionDeclaration(node) &&
    node.name !== undefined &&
    node.body !== undefined
  ) {
    const returned = returnedExpression(node.body.statements);
    if (returned !== null) aliases.set(node.name.text, returned);
  }
}

function collectAliases(source: ts.SourceFile): Aliases {
  const aliases = new Map<string, ts.Expression>();
  walkAst(source, {
    enter: (node) => recordAlias(node, aliases),
    exit: () => undefined,
  });
  return aliases;
}

function flip(signal: Signal): Signal {
  if (signal === 'pending') return 'settled';
  if (signal === 'settled') return 'pending';
  return null;
}

type Frame = {
  readonly expression: ts.Expression;
  readonly negated: boolean;
  readonly seen: ReadonlySet<string>;
};

type Expansion = {
  readonly signal: Signal;
  readonly next: readonly Frame[];
};

const NOTHING_HERE: Expansion = { signal: null, next: [] };

function orient(signal: Signal, negated: boolean): Signal {
  return negated ? flip(signal) : signal;
}

function expandName(
  frame: Frame,
  inner: ts.Expression,
  aliases: Aliases
): Expansion {
  const name = calleeName(inner);
  if (name === null) return NOTHING_HERE;
  if (PENDING_NAME.test(name))
    return { signal: orient('pending', frame.negated), next: [] };
  if (SETTLED_NAME.test(name))
    return { signal: orient('settled', frame.negated), next: [] };
  const aliased = aliases.get(name);
  if (aliased === undefined || frame.seen.has(name)) return NOTHING_HERE;
  return {
    signal: null,
    next: [
      {
        expression: aliased,
        negated: frame.negated,
        seen: new Set([...frame.seen, name]),
      },
    ],
  };
}

function expandFrame(frame: Frame, aliases: Aliases): Expansion {
  const inner = unwrap(frame.expression);
  if (
    ts.isPrefixUnaryExpression(inner) &&
    inner.operator === ts.SyntaxKind.ExclamationToken
  )
    return {
      signal: null,
      next: [{ ...frame, expression: inner.operand, negated: !frame.negated }],
    };
  if (ts.isBinaryExpression(inner)) {
    const operator = inner.operatorToken.kind;
    if (
      operator === ts.SyntaxKind.AmpersandAmpersandToken ||
      operator === ts.SyntaxKind.BarBarToken
    )
      return {
        signal: null,
        next: [inner.left, inner.right].map((expression) => ({
          ...frame,
          expression,
        })),
      };
    return NOTHING_HERE;
  }
  return expandName(frame, inner, aliases);
}

function signalOf(expression: ts.Expression, aliases: Aliases): Signal {
  const pending: Frame[] = [
    { expression, negated: false, seen: new Set<string>() },
  ];
  for (let steps = 0; steps < STEP_LIMIT; steps++) {
    const frame = pending.pop();
    if (frame === undefined) return null;
    const { signal, next } = expandFrame(frame, aliases);
    if (signal !== null) return signal;
    pending.push(...[...next].reverse());
  }
  throw stepLimitError('signalOf');
}

function terms(
  expression: ts.Expression,
  operator: ts.SyntaxKind
): readonly ts.Expression[] {
  const out: ts.Expression[] = [];
  const pending: ts.Expression[] = [expression];
  for (let steps = 0; steps < STEP_LIMIT; steps++) {
    const next = pending.pop();
    if (next === undefined) return out;
    const inner = unwrap(next);
    if (ts.isBinaryExpression(inner) && inner.operatorToken.kind === operator)
      pending.push(inner.right, inner.left);
    else out.push(inner);
  }
  throw stepLimitError('terms');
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

function enclosingFunction(node: ts.Node): ts.Node | null {
  let at: ts.Node | undefined = node.parent;
  for (let depth = 0; depth < STEP_LIMIT; depth++) {
    if (at === undefined) return null;
    if (isFunctionLike(at)) return at;
    at = at.parent;
  }
  throw stepLimitError('enclosingFunction');
}

function returnsMarkup(owner: ts.Node): boolean {
  let found = false;
  walkAst(owner, {
    enter: (node) => {
      if (
        (ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node)) &&
        enclosingFunction(node) === owner
      )
        found = true;
    },
    exit: () => undefined,
  });
  return found;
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
  walkAst(source, {
    enter: (node) => {
      out.push(...nodeViolations(context, node));
    },
    exit: () => undefined,
  });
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
