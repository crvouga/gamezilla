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

type Token =
  | { readonly kind: 'integer'; readonly value: number }
  | { readonly kind: 'text'; readonly value: string }
  | { readonly kind: 'word'; readonly value: string }
  | { readonly kind: 'quoted'; readonly value: string }
  | { readonly kind: 'punct'; readonly value: '(' | ')' | ',' | '||' };

const WORD = /^[A-Za-z_][A-Za-z0-9_]*/;
const INTEGER = /^(?:0|[1-9][0-9]{0,14})/;
const QUOTED = /^"([a-z][a-z0-9_]*)"/;
const SAFE_TEXT = /^[\x20-\x7e]*$/;

function fail(source: string, message: string): never {
  throw new Error(`backfill expression '${source}': ${message}`);
}

function readText(source: string, from: number): [string, number] {
  let out = '';
  let i = from + 1;
  for (;;) {
    const ch = source[i];
    if (ch === undefined) return fail(source, 'unterminated string literal');
    if (ch === "'") {
      if (source[i + 1] === "'") {
        out += "'";
        i += 2;
        continue;
      }
      if (!SAFE_TEXT.test(out) || out.includes('\\')) {
        return fail(source, 'string literals are printable ASCII without \\');
      }
      if (out.length > MAX_BACKFILL_TEXT_LENGTH) {
        return fail(source, 'string literal is too long');
      }
      return [out, i + 1];
    }
    out += ch;
    i += 1;
  }
}

function nextToken(source: string, at: number): [Token, number] {
  const rest = source.slice(at);
  const ch = source[at]!;
  if (ch === '(' || ch === ')' || ch === ',') {
    return [{ kind: 'punct', value: ch }, at + 1];
  }
  if (rest.startsWith('||')) return [{ kind: 'punct', value: '||' }, at + 2];
  if (ch === "'") {
    const [value, end] = readText(source, at);
    return [{ kind: 'text', value }, end];
  }
  const integer = INTEGER.exec(rest);
  if (integer !== null) {
    const next = rest[integer[0].length];
    if (next !== undefined && /[A-Za-z0-9_.]/.test(next)) {
      return fail(source, `unexpected '${next}' after an integer`);
    }
    return [
      { kind: 'integer', value: Number(integer[0]) },
      at + integer[0].length,
    ];
  }
  const quoted = QUOTED.exec(rest);
  if (quoted !== null) {
    return [{ kind: 'quoted', value: quoted[1]! }, at + quoted[0].length];
  }
  const word = WORD.exec(rest);
  if (word !== null) {
    return [{ kind: 'word', value: word[0] }, at + word[0].length];
  }
  return fail(source, `unexpected '${ch}'`);
}

function tokenize(source: string): readonly Token[] {
  if (source.length === 0) return fail(source, 'must be non-empty');
  if (source.length > MAX_BACKFILL_SOURCE_LENGTH) {
    return fail(source, `exceeds ${MAX_BACKFILL_SOURCE_LENGTH} characters`);
  }
  const tokens: Token[] = [];
  let at = 0;
  while (at < source.length) {
    if (source[at] === ' ') {
      at += 1;
      continue;
    }
    const [token, end] = nextToken(source, at);
    tokens.push(token);
    at = end;
  }
  return tokens;
}

const KEYWORD_LITERALS: Readonly<Record<string, BackfillExpression>> = {
  true: { kind: 'boolean', value: true },
  false: { kind: 'boolean', value: false },
  null: { kind: 'null' },
};

class Parser {
  private at = 0;

  constructor(
    private readonly source: string,
    private readonly tokens: readonly Token[]
  ) {}

  parseAll(): BackfillExpression {
    const expr = this.expression(0);
    if (this.at < this.tokens.length) {
      return fail(this.source, 'unexpected trailing input');
    }
    return expr;
  }

  private peek(): Token | undefined {
    return this.tokens[this.at];
  }

  private isPunct(value: string): boolean {
    const token = this.peek();
    return token?.kind === 'punct' && token.value === value;
  }

  private expect(value: string): void {
    if (!this.isPunct(value)) return fail(this.source, `expected '${value}'`);
    this.at += 1;
  }

  private expression(depth: number): BackfillExpression {
    if (depth > MAX_BACKFILL_DEPTH) {
      return fail(this.source, `nesting exceeds ${MAX_BACKFILL_DEPTH}`);
    }
    const first = this.term(depth);
    if (!this.isPunct('||')) return first;
    const parts = [first];
    while (this.isPunct('||')) {
      this.at += 1;
      parts.push(this.term(depth));
    }
    return { kind: 'concat', parts };
  }

  private term(depth: number): BackfillExpression {
    const token = this.peek();
    if (token === undefined) return fail(this.source, 'unexpected end');
    this.at += 1;
    if (token.kind === 'integer')
      return { kind: 'integer', value: token.value };
    if (token.kind === 'text') return { kind: 'text', value: token.value };
    if (token.kind === 'quoted') return { kind: 'column', name: token.value };
    if (token.kind === 'punct') {
      if (token.value !== '(') {
        return fail(this.source, `unexpected '${token.value}'`);
      }
      const inner = this.expression(depth + 1);
      this.expect(')');
      return inner;
    }
    return this.wordTerm(token.value, depth);
  }

  private wordTerm(word: string, depth: number): BackfillExpression {
    const lower = word.toLowerCase();
    if (this.isPunct('(')) {
      if (!Object.hasOwn(BACKFILL_FUNCTIONS, lower)) {
        return fail(this.source, `function '${word}' is not allowed`);
      }
      return this.call(lower as BackfillFunction, depth);
    }
    const literal = KEYWORD_LITERALS[lower];
    if (literal !== undefined) return literal;
    if (word !== lower || !/^[a-z][a-z0-9_]*$/.test(word)) {
      return fail(this.source, `column '${word}' must be snake_case`);
    }
    return { kind: 'column', name: word };
  }

  private call(fn: BackfillFunction, depth: number): BackfillExpression {
    this.expect('(');
    const args = [this.expression(depth + 1)];
    while (this.isPunct(',')) {
      this.at += 1;
      args.push(this.expression(depth + 1));
    }
    this.expect(')');
    const { min, max } = BACKFILL_FUNCTIONS[fn];
    if (args.length < min || args.length > max) {
      return fail(this.source, `${fn} takes ${min} to ${max} arguments`);
    }
    return { kind: 'call', fn, args };
  }
}

export function parseBackfillExpression(source: string): BackfillExpression {
  return new Parser(source, tokenize(source)).parseAll();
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

export function printBackfillExpression(
  expr: BackfillExpression,
  dialect: BackfillDialect
): string {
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
    case 'call':
      return `${expr.fn}(${expr.args.map((a) => printBackfillExpression(a, dialect)).join(', ')})`;
    case 'concat':
      return `(${expr.parts.map((p) => printBackfillExpression(p, dialect)).join(' || ')})`;
  }
}

export function backfillColumnReferences(
  expr: BackfillExpression
): readonly string[] {
  switch (expr.kind) {
    case 'column':
      return [expr.name];
    case 'call':
      return expr.args.flatMap(backfillColumnReferences);
    case 'concat':
      return expr.parts.flatMap(backfillColumnReferences);
    default:
      return [];
  }
}

export function columnBackfill(name: string): BackfillExpression {
  return { kind: 'column', name };
}
