import { present } from '@pkgs/assert-root-shared-ts/present';
import { type Frame, runFrames } from './explicit-frames';
import type { Accessor, Block, Body, Expr } from './hcl-ast';
import type { TemplatePart, Token } from './hcl-lex';
import { HclSyntaxError, lex } from './hcl-lex';

const BINARY_LEVELS: readonly (readonly string[])[] = [
  ['||'],
  ['&&'],
  ['==', '!='],
  ['<', '>', '<=', '>='],
  ['+', '-'],
  ['*', '/', '%'],
];

const STEP_LIMIT = 10_000_000;

// Every grammar rule that a nested construct reaches again runs in its own
// frame, so the grammar recurses through data (a request) rather than through
// calls. Helpers that only descend into a finite, non-recursive part of the
// grammar are ordinary generator delegations.
type ExprRule =
  | { readonly kind: 'conditional' }
  | { readonly kind: 'binary'; readonly level: number }
  | { readonly kind: 'unary' }
  | { readonly kind: 'objectKey' };

type Rule =
  | ExprRule
  | { readonly kind: 'body'; readonly closing: boolean }
  | { readonly kind: 'block'; readonly name: string; readonly line: number };

type Request =
  | { readonly parser: Parser; readonly rule: Rule }
  | { readonly source: string; readonly line: number };

type Parsed = Expr | Body | Block;
type Parse<Result> = Generator<Request, Result, Parsed>;

function asExpr(parsed: Parsed): Expr {
  if ('kind' in parsed) return parsed;
  throw new Error('hcl parser expected an expression');
}

function asBody(parsed: Parsed): Body {
  if ('attributes' in parsed) return parsed;
  throw new Error('hcl parser expected a body');
}

function asBlock(parsed: Parsed): Block {
  if ('labels' in parsed) return parsed;
  throw new Error('hcl parser expected a block');
}

class Parser {
  private pos = 0;

  constructor(private readonly tokens: readonly Token[]) {}

  get tokenCount(): number {
    return this.tokens.length;
  }

  peek(offset = 0): Token {
    return (
      this.tokens[this.pos + offset] ??
      present(this.tokens.at(-1), 'the end-of-input token')
    );
  }

  next(): Token {
    const token = this.peek();
    if (token.type !== 'eof') this.pos += 1;
    return token;
  }

  atPunct(text: string, offset = 0): boolean {
    const t = this.peek(offset);
    return t.type === 'punct' && t.text === text;
  }

  atIdent(text?: string, offset = 0): boolean {
    const t = this.peek(offset);
    return t.type === 'ident' && (text === undefined || t.text === text);
  }

  eatPunct(text: string): boolean {
    if (!this.atPunct(text)) return false;
    this.pos += 1;
    return true;
  }

  expectPunct(text: string): void {
    if (this.eatPunct(text)) return;
    this.fail(`expected "${text}"`);
  }

  expectIdent(): string {
    const t = this.next();
    if (t.type === 'ident') return t.text;
    return this.failAt(t, 'expected an identifier');
  }

  skipNewlines(): void {
    for (let i = 0; i < this.tokens.length; i += 1) {
      if (this.peek().type !== 'newline') return;
      this.pos += 1;
    }
  }

  fail(message: string): never {
    return this.failAt(this.peek(), message);
  }

  failAt(token: Token, message: string): never {
    throw new HclSyntaxError(message, token.line);
  }

  endOfItem(closing: boolean): void {
    if (this.peek().type === 'newline') return;
    if (this.peek().type === 'eof') return;
    if (closing && this.atPunct('}')) return;
    this.fail('expected a newline after the argument');
  }
}

function* sub(parser: Parser, rule: Rule): Parse<Expr> {
  return asExpr(yield { parser, rule });
}

function* subBody(parser: Parser, closing: boolean): Parse<Body> {
  return asBody(yield { parser, rule: { kind: 'body', closing } });
}

function* subBlock(parser: Parser, name: string, line: number): Parse<Block> {
  return asBlock(yield { parser, rule: { kind: 'block', name, line } });
}

function* subSource(source: string, line: number): Parse<Expr> {
  return asExpr(yield { source, line });
}

function ruleFrame(parser: Parser, rule: Rule): Frame<Request, Parsed> {
  switch (rule.kind) {
    case 'conditional':
      return conditional(parser);
    case 'binary':
      return binary(parser, rule.level);
    case 'unary':
      return unary(parser);
    case 'objectKey':
      return objectKey(parser);
    case 'body':
      return body(parser, rule.closing);
    case 'block':
      return block(parser, rule.name, rule.line);
  }
}

function open(request: Request): Frame<Request, Parsed> {
  if ('source' in request) return sourceExpr(request.source, request.line);
  return ruleFrame(request.parser, request.rule);
}

function* sourceExpr(source: string, line: number): Parse<Expr> {
  const parser = new Parser(lex(source, line));
  parser.skipNewlines();
  const expr = yield* sub(parser, { kind: 'conditional' });
  parser.skipNewlines();
  if (parser.peek().type !== 'eof') parser.fail('unexpected trailing input');
  return expr;
}

function* conditional(parser: Parser): Parse<Expr> {
  const test = yield* sub(parser, { kind: 'binary', level: 0 });
  if (!parser.atPunct('?')) return test;
  parser.next();
  const whenTrue = yield* sub(parser, { kind: 'conditional' });
  parser.expectPunct(':');
  const whenFalse = yield* sub(parser, { kind: 'conditional' });
  return {
    kind: 'conditional',
    test,
    then: whenTrue,
    otherwise: whenFalse,
  };
}

function* binary(parser: Parser, level: number): Parse<Expr> {
  const ops = BINARY_LEVELS[level];
  if (ops === undefined) return yield* unary(parser);
  let left = yield* sub(parser, { kind: 'binary', level: level + 1 });
  for (let i = 0; i < parser.tokenCount; i += 1) {
    const t = parser.peek();
    if (t.type !== 'punct' || !ops.includes(t.text)) return left;
    parser.next();
    const right = yield* sub(parser, { kind: 'binary', level: level + 1 });
    left = { kind: 'binary', op: t.text, left, right };
  }
  return left;
}

function unaryOperator(t: Token): '!' | '-' | undefined {
  if (t.type !== 'punct') return undefined;
  if (t.text === '!' || t.text === '-') return t.text;
  return undefined;
}

function* unary(parser: Parser): Parse<Expr> {
  const op = unaryOperator(parser.peek());
  if (op === undefined) return yield* postfix(parser);
  parser.next();
  const operand = yield* sub(parser, { kind: 'unary' });
  return { kind: 'unary', op, operand };
}

function* postfix(parser: Parser): Parse<Expr> {
  let expr = yield* primary(parser);
  for (let i = 0; i < parser.tokenCount; i += 1) {
    if (parser.atPunct('.')) expr = yield* dot(parser, expr);
    else if (parser.atPunct('[')) expr = yield* bracket(parser, expr);
    else return expr;
  }
  return expr;
}

function* dot(parser: Parser, target: Expr): Parse<Expr> {
  parser.next();
  if (parser.eatPunct('*')) {
    return { kind: 'splat', target, path: yield* splatPath(parser) };
  }
  const t = parser.next();
  if (t.type === 'ident') return { kind: 'attr', target, name: t.text };
  if (t.type === 'number') {
    return {
      kind: 'index',
      target,
      key: { kind: 'literal', value: t.value },
    };
  }
  return parser.failAt(t, 'expected an attribute name after "."');
}

function* bracket(parser: Parser, target: Expr): Parse<Expr> {
  parser.next();
  if (parser.atPunct('*') && parser.atPunct(']', 1)) {
    parser.next();
    parser.next();
    return { kind: 'splat', target, path: yield* splatPath(parser) };
  }
  const key = yield* sub(parser, { kind: 'conditional' });
  parser.expectPunct(']');
  return { kind: 'index', target, key };
}

function* splatPath(parser: Parser): Parse<Accessor[]> {
  const path: Accessor[] = [];
  for (let i = 0; i < parser.tokenCount; i += 1) {
    if (parser.atPunct('.') && parser.atIdent(undefined, 1)) {
      parser.next();
      path.push({ kind: 'attr', name: parser.expectIdent() });
    } else if (parser.atPunct('[') && !parser.atPunct('*', 1)) {
      parser.next();
      const key = yield* sub(parser, { kind: 'conditional' });
      parser.expectPunct(']');
      path.push({ kind: 'index', key });
    } else return path;
  }
  return path;
}

function* primary(parser: Parser): Parse<Expr> {
  const t = parser.next();
  switch (t.type) {
    case 'number':
      return { kind: 'literal', value: t.value };
    case 'template':
      return yield* templateExpr(t.parts);
    case 'ident':
      return yield* identExpr(parser, t.text);
    case 'punct':
      return yield* punctPrimary(parser, t);
    default:
      return parser.failAt(t, 'expected an expression');
  }
}

function* templateExpr(parts: readonly TemplatePart[]): Parse<Expr> {
  const out: (string | Expr)[] = [];
  for (const part of parts) {
    if (typeof part === 'string') out.push(part);
    else out.push(yield* subSource(part.source, part.line));
  }
  return { kind: 'template', parts: out };
}

function* identExpr(parser: Parser, name: string): Parse<Expr> {
  if (name === 'true') return { kind: 'literal', value: true };
  if (name === 'false') return { kind: 'literal', value: false };
  if (name === 'null') return { kind: 'literal', value: null };
  if (!parser.atPunct('(')) return { kind: 'name', name };
  parser.next();
  const args: Expr[] = [];
  parser.skipNewlines();
  for (let i = 0; i < parser.tokenCount; i += 1) {
    if (parser.atPunct(')')) break;
    args.push(yield* sub(parser, { kind: 'conditional' }));
    parser.eatPunct('...');
    parser.skipNewlines();
    if (!parser.eatPunct(',')) break;
    parser.skipNewlines();
  }
  parser.expectPunct(')');
  return { kind: 'call', name, args };
}

function* punctPrimary(
  parser: Parser,
  t: { readonly text: string; readonly line: number }
): Parse<Expr> {
  if (t.text === '(') {
    const inner = yield* sub(parser, { kind: 'conditional' });
    parser.expectPunct(')');
    return inner;
  }
  if (t.text === '[') return yield* tuple(parser);
  if (t.text === '{') return yield* object(parser);
  return parser.failAt(
    { type: 'punct', text: t.text, line: t.line },
    `unexpected "${t.text}"`
  );
}

function* tuple(parser: Parser): Parse<Expr> {
  parser.skipNewlines();
  if (parser.atIdent('for')) return yield* forExpr(parser, false, ']');
  const items: Expr[] = [];
  for (let i = 0; i < parser.tokenCount; i += 1) {
    if (parser.atPunct(']')) break;
    items.push(yield* sub(parser, { kind: 'conditional' }));
    parser.skipNewlines();
    if (!parser.eatPunct(',')) break;
    parser.skipNewlines();
  }
  parser.expectPunct(']');
  return { kind: 'tuple', items };
}

function* object(parser: Parser): Parse<Expr> {
  parser.skipNewlines();
  if (parser.atIdent('for')) return yield* forExpr(parser, true, '}');
  const entries: { key: Expr; value: Expr }[] = [];
  for (let i = 0; i < parser.tokenCount; i += 1) {
    if (parser.atPunct('}')) break;
    const key = yield* sub(parser, { kind: 'objectKey' });
    if (!parser.eatPunct('=') && !parser.eatPunct(':')) {
      parser.fail('expected "=" or ":" after an object key');
    }
    const value = yield* sub(parser, { kind: 'conditional' });
    entries.push({ key, value });
    parser.skipNewlines();
    parser.eatPunct(',');
    parser.skipNewlines();
  }
  parser.expectPunct('}');
  return { kind: 'object', entries };
}

function isKeySeparator(t: Token): boolean {
  return t.type === 'punct' && (t.text === '=' || t.text === ':');
}

function* objectKey(parser: Parser): Parse<Expr> {
  const t = parser.peek();
  if (t.type === 'ident' && isKeySeparator(parser.peek(1))) {
    parser.next();
    return { kind: 'literal', value: t.text };
  }
  return yield* postfix(parser);
}

function forVariables(parser: Parser): {
  keyVar: string | null;
  valueVar: string;
} {
  const first = parser.expectIdent();
  if (!parser.eatPunct(',')) return { keyVar: null, valueVar: first };
  return { keyVar: first, valueVar: parser.expectIdent() };
}

function* forExpr(
  parser: Parser,
  asObject: boolean,
  closing: string
): Parse<Expr> {
  parser.next();
  const { keyVar, valueVar } = forVariables(parser);
  if (!parser.atIdent('in')) parser.fail('expected "in"');
  parser.next();
  const collection = yield* sub(parser, { kind: 'conditional' });
  parser.expectPunct(':');
  parser.skipNewlines();
  let keyExpr: Expr | null = null;
  let valueExpr = yield* sub(parser, { kind: 'conditional' });
  if (asObject) {
    parser.expectPunct('=>');
    keyExpr = valueExpr;
    valueExpr = yield* sub(parser, { kind: 'conditional' });
    parser.eatPunct('...');
  }
  parser.skipNewlines();
  let condition: Expr | null = null;
  if (parser.atIdent('if')) {
    parser.next();
    condition = yield* sub(parser, { kind: 'conditional' });
    parser.skipNewlines();
  }
  parser.expectPunct(closing);
  return {
    kind: 'for',
    keyVar,
    valueVar,
    collection,
    keyExpr,
    valueExpr,
    condition,
    asObject,
  };
}

function collectLabels(parser: Parser): string[] {
  const labels: string[] = [];
  for (let i = 0; i < parser.tokenCount; i += 1) {
    const t = parser.peek();
    if (t.type === 'ident') labels.push(t.text);
    else if (t.type === 'template') {
      labels.push(t.parts.filter((p) => typeof p === 'string').join(''));
    } else break;
    parser.next();
  }
  return labels;
}

function* block(parser: Parser, type: string, line: number): Parse<Block> {
  const labels = collectLabels(parser);
  parser.expectPunct('{');
  const inner = yield* subBody(parser, true);
  parser.expectPunct('}');
  return { type, labels, body: inner, line };
}

function* body(parser: Parser, closing: boolean): Parse<Body> {
  const attributes = new Map<string, Expr>();
  const blocks: Block[] = [];
  for (let i = 0; i < parser.tokenCount; i += 1) {
    parser.skipNewlines();
    if (closing ? parser.atPunct('}') : parser.peek().type === 'eof') break;
    if (parser.peek().type === 'eof') parser.fail('unterminated block');
    const first = parser.next();
    const name =
      first.type === 'ident'
        ? first.text
        : parser.failAt(first, 'expected an argument or block');
    if (parser.eatPunct('=')) {
      attributes.set(name, yield* sub(parser, { kind: 'conditional' }));
    } else {
      blocks.push(yield* subBlock(parser, name, first.line));
    }
    parser.endOfItem(closing);
  }
  return { attributes, blocks };
}

export function parseExpression(source: string, firstLine = 1): Expr {
  return asExpr(
    runFrames<Request, Parsed>(sourceExpr(source, firstLine), open, STEP_LIMIT)
  );
}

export function parseConfig(source: string): Body {
  const root = body(new Parser(lex(source)), false);
  return asBody(runFrames<Request, Parsed>(root, open, STEP_LIMIT));
}
