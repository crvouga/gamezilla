import { present } from '@pkgs/assert-root-shared-ts/present';
export type BackfillFunction = 'coalesce' | 'trim' | 'lower' | 'upper';

export type BackfillExpression =
  | { readonly kind: 'integer'; readonly value: number }
  | { readonly kind: 'text'; readonly value: string }
  | { readonly kind: 'boolean'; readonly value: boolean }
  | { readonly kind: 'null' }
  | { readonly kind: 'column'; readonly name: string }
  | {
      readonly kind: 'call';
      readonly fn: BackfillFunction;
      readonly args: readonly BackfillExpression[];
    }
  | {
      readonly kind: 'concat';
      readonly parts: readonly BackfillExpression[];
    };

export type BackfillDialect = 'postgres' | 'sqlite';

export const BACKFILL_FUNCTIONS: Readonly<
  Record<BackfillFunction, { readonly min: number; readonly max: number }>
> = {
  coalesce: { min: 2, max: 8 },
  trim: { min: 1, max: 1 },
  lower: { min: 1, max: 1 },
  upper: { min: 1, max: 1 },
};

export const MAX_BACKFILL_SOURCE_LENGTH = 256;
export const MAX_BACKFILL_DEPTH = 8;
export const MAX_BACKFILL_TEXT_LENGTH = 128;

// A source of at most MAX_BACKFILL_SOURCE_LENGTH characters yields at most
// that many tokens, and each token costs at most two parser steps.
const MAX_BACKFILL_PARSE_STEPS = 4 * MAX_BACKFILL_SOURCE_LENGTH;
// Upper bound on the nodes visited by a tree walk, so a walk always ends.
const MAX_BACKFILL_WALK_STEPS = 4096;

type Token =
  | { readonly kind: 'integer'; readonly value: number }
  | { readonly kind: 'text'; readonly value: string }
  | { readonly kind: 'word'; readonly value: string }
  | { readonly kind: 'quoted'; readonly value: string }
  | { readonly kind: 'punct'; readonly value: '(' | ')' | ',' | '||' };

type Read = { readonly token: Token; readonly length: number };

const WORD = /^[A-Za-z_][A-Za-z0-9_]*/;
const INTEGER = /^(?:0|[1-9][0-9]{0,14})/;
const QUOTED = /^"([a-z][a-z0-9_]*)"/;
const SAFE_TEXT = /^[\x20-\x7e]*$/;
const SNAKE_COLUMN = /^[a-z][a-z0-9_]*$/;

function fail(source: string, message: string): never {
  throw new Error(`backfill expression '${source}': ${message}`);
}

function checkedText(source: string, value: string): string {
  if (!SAFE_TEXT.test(value) || value.includes('\\')) {
    return fail(source, 'string literals are printable ASCII without \\');
  }
  if (value.length > MAX_BACKFILL_TEXT_LENGTH) {
    return fail(source, 'string literal is too long');
  }
  return value;
}

function readText(source: string, from: number): [string, number] {
  let out = '';
  let i = from + 1;
  for (let step = 0; step < MAX_BACKFILL_SOURCE_LENGTH; step++) {
    const ch = source[i];
    if (ch === undefined) break;
    if (ch !== "'") {
      out += ch;
      i += 1;
      continue;
    }
    if (source[i + 1] === "'") {
      out += "'";
      i += 2;
      continue;
    }
    return [checkedText(source, out), i + 1];
  }
  return fail(source, 'unterminated string literal');
}

function readPunctuation(ch: string, rest: string): Read | undefined {
  if (ch === '(' || ch === ')' || ch === ',') {
    return { token: { kind: 'punct', value: ch }, length: 1 };
  }
  if (rest.startsWith('||')) {
    return { token: { kind: 'punct', value: '||' }, length: 2 };
  }
  return undefined;
}

function readQuotedText(source: string, at: number): Read | undefined {
  if (source[at] !== "'") return undefined;
  const [value, end] = readText(source, at);
  return { token: { kind: 'text', value }, length: end - at };
}

function readInteger(source: string, rest: string): Read | undefined {
  const integer = INTEGER.exec(rest);
  if (integer === null) return undefined;
  const next = rest[integer[0].length];
  if (next !== undefined && /[A-Za-z0-9_.]/.test(next)) {
    return fail(source, `unexpected '${next}' after an integer`);
  }
  return {
    token: { kind: 'integer', value: Number(integer[0]) },
    length: integer[0].length,
  };
}

function readName(rest: string): Read | undefined {
  const quoted = QUOTED.exec(rest);
  if (quoted !== null) {
    return {
      token: { kind: 'quoted', value: present(quoted[1], 'quoted[1]') },
      length: quoted[0].length,
    };
  }
  const word = WORD.exec(rest);
  if (word === null) return undefined;
  return { token: { kind: 'word', value: word[0] }, length: word[0].length };
}

function nextToken(source: string, at: number): Read {
  const rest = source.slice(at);
  const ch = present(source[at], 'source[at]');
  const read =
    readPunctuation(ch, rest) ??
    readQuotedText(source, at) ??
    readInteger(source, rest) ??
    readName(rest);
  if (read === undefined) return fail(source, `unexpected '${ch}'`);
  return read;
}

function tokenize(source: string): readonly Token[] {
  if (source.length === 0) return fail(source, 'must be non-empty');
  if (source.length > MAX_BACKFILL_SOURCE_LENGTH) {
    return fail(source, `exceeds ${MAX_BACKFILL_SOURCE_LENGTH} characters`);
  }
  const tokens: Token[] = [];
  let at = 0;
  for (let step = 0; step <= MAX_BACKFILL_SOURCE_LENGTH; step++) {
    if (at >= source.length) return tokens;
    if (source[at] === ' ') {
      at += 1;
      continue;
    }
    const read = nextToken(source, at);
    tokens.push(read.token);
    at += read.length;
  }
  return fail(source, `exceeds ${MAX_BACKFILL_SOURCE_LENGTH} characters`);
}

const KEYWORD_LITERALS: Readonly<Record<string, BackfillExpression>> = {
  true: { kind: 'boolean', value: true },
  false: { kind: 'boolean', value: false },
  null: { kind: 'null' },
};

function isBackfillFunction(name: string): name is BackfillFunction {
  return Object.hasOwn(BACKFILL_FUNCTIONS, name);
}

function joinParts(parts: readonly BackfillExpression[]): BackfillExpression {
  if (parts.length === 1) return present(parts[0], 'expression part');
  return { kind: 'concat', parts };
}

function readColumnName(source: string, word: string): BackfillExpression {
  if (word !== word.toLowerCase() || !SNAKE_COLUMN.test(word)) {
    return fail(source, `column '${word}' must be snake_case`);
  }
  return { kind: 'column', name: word };
}

// Open constructs of the recursive-descent grammar, kept on an explicit stack:
// an expression collecting `||` terms, a parenthesised group awaiting `)`, or
// a function call collecting arguments.
type ExprFrame = {
  readonly kind: 'expr';
  readonly depth: number;
  readonly parts: BackfillExpression[];
};
type GroupFrame = { readonly kind: 'group' };
type CallFrame = {
  readonly kind: 'call';
  readonly fn: BackfillFunction;
  readonly depth: number;
  readonly args: BackfillExpression[];
};
type Frame = ExprFrame | GroupFrame | CallFrame;

class Parser {
  private at = 0;
  private readonly frames: Frame[] = [];
  // The most recently completed term or expression, waiting for its parent.
  private pending: BackfillExpression | undefined = undefined;

  constructor(
    private readonly source: string,
    private readonly tokens: readonly Token[]
  ) {}

  parseAll(): BackfillExpression {
    this.openExpression(0);
    for (let step = 0; step < MAX_BACKFILL_PARSE_STEPS; step++) {
      if (this.frames.length === 0) return this.finishRoot();
      this.advance();
    }
    return fail(this.source, 'expression is too complex');
  }

  private finishRoot(): BackfillExpression {
    if (this.at < this.tokens.length) {
      return fail(this.source, 'unexpected trailing input');
    }
    return present(this.pending, 'parsed expression');
  }

  private advance(): void {
    if (this.pending === undefined) {
      this.readTerm();
      return;
    }
    this.attach();
  }

  private attach(): void {
    const value = present(this.pending, 'pending value');
    this.pending = undefined;
    const top = present(this.frames.at(-1), 'open frame');
    switch (top.kind) {
      case 'expr':
        this.attachToExpr(top, value);
        return;
      case 'group':
        this.closeGroup(value);
        return;
      case 'call':
        this.attachToCall(top, value);
        return;
    }
  }

  private attachToExpr(frame: ExprFrame, value: BackfillExpression): void {
    frame.parts.push(value);
    if (this.isPunct('||')) {
      this.at += 1;
      return;
    }
    this.frames.pop();
    this.pending = joinParts(frame.parts);
  }

  private closeGroup(value: BackfillExpression): void {
    this.expect(')');
    this.frames.pop();
    this.pending = value;
  }

  private attachToCall(frame: CallFrame, value: BackfillExpression): void {
    frame.args.push(value);
    if (this.isPunct(',')) {
      this.at += 1;
      this.openExpression(frame.depth + 1);
      return;
    }
    this.expect(')');
    this.frames.pop();
    this.pending = this.buildCall(frame.fn, frame.args);
  }

  private buildCall(
    fn: BackfillFunction,
    args: readonly BackfillExpression[]
  ): BackfillExpression {
    const { min, max } = BACKFILL_FUNCTIONS[fn];
    if (args.length < min || args.length > max) {
      return fail(this.source, `${fn} takes ${min} to ${max} arguments`);
    }
    return { kind: 'call', fn, args };
  }

  private readTerm(): void {
    const depth = this.currentDepth();
    const token = this.take();
    switch (token.kind) {
      case 'integer':
        this.pending = { kind: 'integer', value: token.value };
        return;
      case 'text':
        this.pending = { kind: 'text', value: token.value };
        return;
      case 'quoted':
        this.pending = { kind: 'column', name: token.value };
        return;
      case 'punct':
        if (token.value !== '(') {
          return fail(this.source, `unexpected '${token.value}'`);
        }
        this.frames.push({ kind: 'group' });
        this.openExpression(depth + 1);
        return;
      case 'word':
        this.readWord(token.value, depth);
        return;
    }
  }

  private readWord(word: string, depth: number): void {
    const lower = word.toLowerCase();
    if (this.isPunct('(')) {
      this.openCall(word, lower, depth);
      return;
    }
    const literal = KEYWORD_LITERALS[lower];
    if (literal !== undefined) {
      this.pending = literal;
      return;
    }
    this.pending = readColumnName(this.source, word);
  }

  private openCall(word: string, name: string, depth: number): void {
    if (!isBackfillFunction(name)) {
      return fail(this.source, `function '${word}' is not allowed`);
    }
    this.at += 1;
    this.frames.push({ kind: 'call', fn: name, depth, args: [] });
    this.openExpression(depth + 1);
  }

  private openExpression(depth: number): void {
    if (depth > MAX_BACKFILL_DEPTH) {
      return fail(this.source, `nesting exceeds ${MAX_BACKFILL_DEPTH}`);
    }
    this.frames.push({ kind: 'expr', depth, parts: [] });
  }

  private currentDepth(): number {
    const top = this.frames.at(-1);
    if (top?.kind !== 'expr') {
      return fail(this.source, 'expected an expression');
    }
    return top.depth;
  }

  private take(): Token {
    const token = this.peek();
    if (token === undefined) return fail(this.source, 'unexpected end');
    this.at += 1;
    return token;
  }

  private peek(): Token | undefined {
    return this.tokens[this.at];
  }

  private isPunct(value: string): boolean {
    const token = this.peek();
    return token?.kind === 'punct' && token.value === value;
  }

  private expect(value: string): void {
    if (!this.isPunct(value)) {
      return fail(this.source, `expected '${value}'`);
    }
    this.at += 1;
  }
}

export function parseBackfillExpression(source: string): BackfillExpression {
  return new Parser(source, tokenize(source)).parseAll();
}

function childrenOf(expr: BackfillExpression): readonly BackfillExpression[] {
  switch (expr.kind) {
    case 'call':
      return expr.args;
    case 'concat':
      return expr.parts;
    default:
      return [];
  }
}

function walkLimitExceeded(): never {
  throw new Error('backfill expression exceeds the tree walk limit');
}

export function backfillColumnReferences(
  expr: BackfillExpression
): readonly string[] {
  const names: string[] = [];
  const pending: BackfillExpression[] = [expr];
  for (let step = 0; step < MAX_BACKFILL_WALK_STEPS; step++) {
    const node = pending.pop();
    if (node === undefined) return names;
    if (node.kind === 'column') names.push(node.name);
    pending.push(...[...childrenOf(node)].reverse());
  }
  return walkLimitExceeded();
}

function quoteColumn(name: string): string {
  return `"${name}"`;
}

function printLiteralText(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

function printBoolean(value: boolean, dialect: BackfillDialect): string {
  if (dialect === 'sqlite') return value ? '1' : '0';
  return value ? 'TRUE' : 'FALSE';
}

function printLeaf(expr: BackfillExpression, dialect: BackfillDialect): string {
  switch (expr.kind) {
    case 'integer':
      return String(expr.value);
    case 'text':
      return printLiteralText(expr.value);
    case 'boolean':
      return printBoolean(expr.value, dialect);
    case 'null':
      return 'NULL';
    case 'column':
      return quoteColumn(expr.name);
    default:
      throw new Error(`printLeaf: '${expr.kind}' is not a leaf expression`);
  }
}

type PrintPiece =
  | { readonly kind: 'text'; readonly text: string }
  | { readonly kind: 'expr'; readonly expr: BackfillExpression };

function joinPieces(
  items: readonly BackfillExpression[],
  separator: string
): PrintPiece[] {
  const pieces: PrintPiece[] = [];
  for (const [index, item] of items.entries()) {
    if (index > 0) pieces.push({ kind: 'text', text: separator });
    pieces.push({ kind: 'expr', expr: item });
  }
  return pieces;
}

function printPieces(
  expr: BackfillExpression,
  dialect: BackfillDialect
): PrintPiece[] {
  switch (expr.kind) {
    case 'call':
      return [
        { kind: 'text', text: `${expr.fn}(` },
        ...joinPieces(expr.args, ', '),
        { kind: 'text', text: ')' },
      ];
    case 'concat':
      return [
        { kind: 'text', text: '(' },
        ...joinPieces(expr.parts, ' || '),
        { kind: 'text', text: ')' },
      ];
    default:
      return [{ kind: 'text', text: printLeaf(expr, dialect) }];
  }
}

export function printBackfillExpression(
  expr: BackfillExpression,
  dialect: BackfillDialect
): string {
  const out: string[] = [];
  const pending: PrintPiece[] = [{ kind: 'expr', expr }];
  for (let step = 0; step < MAX_BACKFILL_WALK_STEPS; step++) {
    const piece = pending.pop();
    if (piece === undefined) return out.join('');
    if (piece.kind === 'text') {
      out.push(piece.text);
    } else {
      pending.push(...printPieces(piece.expr, dialect).reverse());
    }
  }
  return walkLimitExceeded();
}

export function columnBackfill(name: string): BackfillExpression {
  return { kind: 'column', name };
}
