import ts from 'typescript';
import {
  boundedTreeWalk,
  type Expansion,
  firstResult,
  syntaxChildren,
  unwindBounded,
  walkSyntax,
} from './bounded-walk';
import {
  type StabilitySource,
  styleViolations,
} from './layout-stability-styles';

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
const FRAMED_MEDIA = 'pkgs/ui-root-client-ts/src/image/index.tsx';
const KNOWN_JUMPS: ReadonlySet<string> = new Set([
  'libs/game-matchmaking-client-ts/src/profile-match-placeholders.tsx',
  'libs/game-puzzle-client-ts/src/catalogue-load-hub-view.tsx',
  'libs/game-puzzle-client-ts/src/catalogue-load-source-view.tsx',
  'libs/game-puzzle-client-ts/src/puzzle-play-status-view.tsx',
  'libs/game-puzzle-client-ts/src/puzzles-home-view.tsx',
]);

const HOLD_THE_PLACE =
  'show LoadingState (or a Spinner where a value or avatar belongs) so the wait is visible and the page does not move when it settles, or say why nothing can move with <AbsentWhilePending reason="…" />';

type Decided = 'pending' | 'settled';
type Signal = Decided | null;
type Aliases = ReadonlyMap<string, ts.Expression>;

function unwrap(expression: ts.Expression): ts.Expression {
  return unwindBounded(expression, (current) =>
    ts.isParenthesizedExpression(current) ||
    ts.isNonNullExpression(current) ||
    ts.isAsExpression(current)
      ? current.expression
      : undefined
  );
}

function calleeName(expression: ts.Expression): string | null {
  const callee = ts.isCallExpression(expression)
    ? expression.expression
    : expression;
  if (ts.isIdentifier(callee)) return callee.text;
  if (ts.isPropertyAccessExpression(callee)) return callee.name.text;
  return null;
}

function functionBody(
  fn: ts.ArrowFunction | ts.FunctionExpression
): ts.Expression | null {
  if (!ts.isBlock(fn.body)) return fn.body;
  const last = fn.body.statements.at(-1);
  return last !== undefined &&
    ts.isReturnStatement(last) &&
    last.expression !== undefined
    ? last.expression
    : null;
}

function bodyOf(initializer: ts.Expression): ts.Expression | null {
  const value = unwindBounded(unwrap(initializer), (current) => {
    if (ts.isArrowFunction(current) || ts.isFunctionExpression(current)) {
      return undefined;
    }
    const first = ts.isCallExpression(current)
      ? current.arguments[0]
      : undefined;
    return first === undefined ? undefined : unwrap(first);
  });
  if (ts.isArrowFunction(value) || ts.isFunctionExpression(value))
    return functionBody(value);
  return null;
}

function registerVariableAlias(
  aliases: Map<string, ts.Expression>,
  node: ts.Node
): void {
  if (
    !ts.isVariableDeclaration(node) ||
    !ts.isIdentifier(node.name) ||
    node.initializer === undefined
  )
    return;
  const body = bodyOf(node.initializer);
  if (body !== null) aliases.set(node.name.text, body);
}

function registerFunctionAlias(
  aliases: Map<string, ts.Expression>,
  node: ts.Node
): void {
  if (
    !ts.isFunctionDeclaration(node) ||
    node.name === undefined ||
    node.body === undefined
  )
    return;
  const last = node.body.statements.at(-1);
  if (
    last !== undefined &&
    ts.isReturnStatement(last) &&
    last.expression !== undefined
  )
    aliases.set(node.name.text, last.expression);
}

function collectAliases(source: ts.SourceFile): Aliases {
  const aliases = new Map<string, ts.Expression>();
  walkSyntax(source, (node) => {
    registerVariableAlias(aliases, node);
    registerFunctionAlias(aliases, node);
  });
  return aliases;
}

function flipWhen(signal: Decided, flipped: boolean): Decided {
  if (!flipped) return signal;
  return signal === 'pending' ? 'settled' : 'pending';
}

type SignalFrame = {
  readonly expression: ts.Expression;
  readonly flipped: boolean;
  readonly seen: ReadonlySet<string>;
};

function isLogicalOperator(kind: ts.SyntaxKind): boolean {
  return (
    kind === ts.SyntaxKind.AmpersandAmpersandToken ||
    kind === ts.SyntaxKind.BarBarToken
  );
}

function signalOfName(
  frame: SignalFrame,
  inner: ts.Expression,
  aliases: Aliases
): Expansion<SignalFrame, Decided> {
  const name = calleeName(inner);
  if (name === null) return { result: null };
  if (PENDING_NAME.test(name))
    return { result: flipWhen('pending', frame.flipped) };
  if (SETTLED_NAME.test(name))
    return { result: flipWhen('settled', frame.flipped) };
  const aliased = aliases.get(name);
  if (aliased === undefined || frame.seen.has(name)) return { result: null };
  return {
    result: null,
    children: [
      {
        expression: aliased,
        flipped: frame.flipped,
        seen: new Set([...frame.seen, name]),
      },
    ],
  };
}

function expandSignal(
  frame: SignalFrame,
  aliases: Aliases
): Expansion<SignalFrame, Decided> {
  const inner = unwrap(frame.expression);
  if (
    ts.isPrefixUnaryExpression(inner) &&
    inner.operator === ts.SyntaxKind.ExclamationToken
  )
    return {
      result: null,
      children: [
        { ...frame, expression: inner.operand, flipped: !frame.flipped },
      ],
    };
  if (
    ts.isBinaryExpression(inner) &&
    isLogicalOperator(inner.operatorToken.kind)
  )
    return {
      result: null,
      children: [inner.left, inner.right].map((expression) => ({
        ...frame,
        expression,
      })),
    };
  return signalOfName(frame, inner, aliases);
}

function signalOf(expression: ts.Expression, aliases: Aliases): Signal {
  return firstResult<SignalFrame, Decided>(
    [{ expression, flipped: false, seen: new Set() }],
    (frame) => expandSignal(frame, aliases)
  );
}

function operands(
  expression: ts.Expression,
  operator: ts.SyntaxKind
): readonly ts.Expression[] {
  const inner = unwrap(expression);
  return ts.isBinaryExpression(inner) && inner.operatorToken.kind === operator
    ? [inner.left, inner.right]
    : [];
}

function terms(
  expression: ts.Expression,
  operator: ts.SyntaxKind
): readonly ts.Expression[] {
  const out: ts.Expression[] = [];
  boundedTreeWalk(
    [expression],
    (item) => operands(item, operator),
    (item) => {
      if (operands(item, operator).length === 0) out.push(unwrap(item));
    }
  );
  return out;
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
  boundedTreeWalk(
    [owner],
    (child) =>
      child !== owner && isFunctionLike(child) ? [] : syntaxChildren(child),
    (child) => {
      if (ts.isJsxElement(child) || ts.isJsxSelfClosingElement(child))
        found = true;
    }
  );
  return found;
}

function enclosingFunction(node: ts.Node): ts.Node | null {
  const owner = unwindBounded<ts.Node | undefined>(node.parent, (ancestor) =>
    ancestor === undefined || isFunctionLike(ancestor)
      ? undefined
      : ancestor.parent
  );
  return owner !== undefined && isFunctionLike(owner) ? owner : null;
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

function unsizedMediaViolation(
  context: Context,
  node: ts.JsxElement | ts.JsxSelfClosingElement
): string | null {
  const { tagName, attributes } = openingElement(node);
  const tag = tagName.getText();
  if ((tag !== 'img' && tag !== 'video') || context.path === FRAMED_MEDIA)
    return null;
  if (
    jsxAttribute(attributes, 'width') !== undefined &&
    jsxAttribute(attributes, 'height') !== undefined
  )
    return null;
  return `${context.path}:${lineOf(context.source, node)}: <${tag}> has no width and height, so the page moves when it loads — use Image, or give it both`;
}

function isKnownJump(node: ts.JsxElement | ts.JsxSelfClosingElement): boolean {
  return (
    jsxAttribute(openingElement(node).attributes, 'knownJump') !== undefined
  );
}

function knownJumpViolation(
  context: Context,
  node: ts.JsxElement | ts.JsxSelfClosingElement
): string | null {
  return isKnownJump(node) && !KNOWN_JUMPS.has(context.path)
    ? `${context.path}:${lineOf(context.source, node)}: knownJump excuses a layout shift, and KNOWN_JUMPS only shrinks — ${HOLD_THE_PLACE}`
    : null;
}

function fixedJumpViolations(context: Context): readonly string[] {
  if (!KNOWN_JUMPS.has(context.path)) return [];
  let excused = false;
  walkSyntax(context.source, (node) => {
    if (
      (ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node)) &&
      isKnownJump(node)
    )
      excused = true;
  });
  return excused
    ? []
    : [
        `${context.path}: its layout shift is fixed — remove it from KNOWN_JUMPS`,
      ];
}

function nodeViolations(context: Context, node: ts.Node): readonly string[] {
  if (ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node))
    return [
      showViolation(context, node),
      unsizedMediaViolation(context, node),
      knownJumpViolation(context, node),
    ].filter((line) => line !== null);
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
  const out: string[] = [...fixedJumpViolations(context)];
  walkSyntax(source, (node) => {
    out.push(...nodeViolations(context, node));
  });
  return out;
}

export function layoutStabilityViolations(
  files: readonly StabilitySource[]
): readonly string[] {
  return files
    .filter((file) => !NOT_PRODUCT_SOURCE.test(file.path))
    .flatMap((file) =>
      file.path.endsWith('.css')
        ? styleViolations(file)
        : sourceViolations(file)
    );
}
