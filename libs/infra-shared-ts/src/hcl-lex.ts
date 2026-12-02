import { present } from '@pkgs/assert-root-shared-ts/present';

export type TemplatePart =
  | string
  | { readonly source: string; readonly line: number };

export type Token =
  | { readonly type: 'ident'; readonly text: string; readonly line: number }
  | { readonly type: 'number'; readonly value: number; readonly line: number }
  | {
      readonly type: 'template';
      readonly parts: readonly TemplatePart[];
      readonly line: number;
    }
  | { readonly type: 'punct'; readonly text: string; readonly line: number }
  | { readonly type: 'newline'; readonly line: number }
  | { readonly type: 'eof'; readonly line: number };

export class HclSyntaxError extends Error {
  readonly line: number;

  constructor(message: string, line: number) {
    super(`line ${line}: ${message}`);
    this.name = 'HclSyntaxError';
    this.line = line;
  }
}

type State = {
  readonly src: string;
  pos: number;
  line: number;
  readonly tokens: Token[];
  readonly brackets: string[];
};

const PUNCT3 = ['...'];
const PUNCT2 = ['==', '!=', '<=', '>=', '&&', '||', '=>'];
const PUNCT1 = '{}[]():,.?=<>+-*/%!';
const CLOSER: Readonly<Record<string, string>> = {
  ')': '(',
  ']': '[',
  '}': '{',
};

const isDigit = (c: string): boolean => c >= '0' && c <= '9';
const isIdentStart = (c: string): boolean => /[A-Za-z_]/.test(c);
const isIdentPart = (c: string): boolean => /[A-Za-z0-9_-]/.test(c);

function peek(s: State, offset = 0): string {
  return s.src.charAt(s.pos + offset);
}

function newlineSignificant(s: State): boolean {
  const top = s.brackets[s.brackets.length - 1];
  return top === undefined || top === '{';
}

function pushNewline(s: State): void {
  if (!newlineSignificant(s)) return;
  const last = s.tokens[s.tokens.length - 1];
  if (last === undefined || last.type === 'newline') return;
  s.tokens.push({ type: 'newline', line: s.line });
}

function skipSpace(s: State): boolean {
  const c = peek(s);
  if (c !== ' ' && c !== '\t' && c !== '\r') return false;
  s.pos += 1;
  return true;
}

function skipNewline(s: State): boolean {
  if (peek(s) !== '\n') return false;
  pushNewline(s);
  s.pos += 1;
  s.line += 1;
  return true;
}

function skipLineComment(s: State): boolean {
  const c = peek(s);
  if (c !== '#' && !(c === '/' && peek(s, 1) === '/')) return false;
  const newline = s.src.indexOf('\n', s.pos);
  s.pos = newline === -1 ? s.src.length : newline;
  return true;
}

function skipBlockComment(s: State): boolean {
  if (peek(s) !== '/' || peek(s, 1) !== '*') return false;
  const end = s.src.indexOf('*/', s.pos + 2);
  const stop = end === -1 ? s.src.length : end + 2;
  for (let i = s.pos; i < stop; i += 1) {
    if (s.src.charAt(i) === '\n') s.line += 1;
  }
  s.pos = stop;
  return true;
}

function skipTrivia(s: State): boolean {
  return (
    skipSpace(s) || skipNewline(s) || skipLineComment(s) || skipBlockComment(s)
  );
}

// A string or an interpolation that is still open while scanning a template.
// A quoted scope ends at its closing quote; an interpolation scope ends when
// its braces balance. Scopes nest by stacking, so no call recurses.
type Scope = { quoted: boolean; depth: number };
type ScanEvent =
  | 'escape'
  | 'close'
  | 'interpolate'
  | 'quote'
  | 'open'
  | 'brace'
  | 'plain';

function quotedEvent(src: string, i: number): ScanEvent {
  const c = src.charAt(i);
  if (c === '\\') return 'escape';
  if (c === '"') return 'close';
  if ((c === '$' || c === '%') && src.charAt(i + 1) === '{') {
    return 'interpolate';
  }
  return 'plain';
}

function codeEvent(c: string): ScanEvent {
  if (c === '"') return 'quote';
  if (c === '{') return 'open';
  if (c === '}') return 'brace';
  return 'plain';
}

function eventAt(src: string, i: number, scope: Scope): ScanEvent {
  return scope.quoted ? quotedEvent(src, i) : codeEvent(src.charAt(i));
}

// Applies an event to the innermost scope and returns how many characters
// after the current one the event consumes.
function applyEvent(event: ScanEvent, scopes: Scope[]): number {
  const top = present(scopes.at(-1), 'an open string or interpolation');
  switch (event) {
    case 'escape':
      return 1;
    case 'interpolate':
      scopes.push({ quoted: false, depth: 1 });
      return 1;
    case 'quote':
      scopes.push({ quoted: true, depth: 0 });
      return 0;
    case 'open':
      top.depth += 1;
      return 0;
    case 'brace':
      top.depth -= 1;
      if (top.depth === 0) scopes.pop();
      return 0;
    case 'close':
      scopes.pop();
      return 0;
    case 'plain':
      return 0;
  }
}

function scanEnd(src: string, start: number, scopes: Scope[]): number {
  let skip = 0;
  for (let i = start; i < src.length; i += 1) {
    if (skip > 0) {
      skip -= 1;
      continue;
    }
    const scope = present(scopes.at(-1), 'an open string or interpolation');
    skip = applyEvent(eventAt(src, i, scope), scopes);
    if (scopes.length === 0) return i + 1;
  }
  return src.length;
}

function quotedEnd(src: string, start: number): number {
  return scanEnd(src, start, [{ quoted: true, depth: 0 }]);
}

function interpolationEnd(src: string, start: number): number {
  return scanEnd(src, start, [{ quoted: false, depth: 1 }]);
}

const ESCAPES: Readonly<Record<string, string>> = {
  n: '\n',
  t: '\t',
  r: '\r',
  '"': '"',
  '\\': '\\',
};

type Escape = { readonly text: string; readonly following: number };

// Decodes the escape whose backslash is at `backslash`. `following` counts
// the characters after the backslash that the escape consumes.
function escapeAt(raw: string, backslash: number): Escape {
  const next = raw.charAt(backslash + 1);
  if (next !== 'u' && next !== 'U') {
    return { text: ESCAPES[next] ?? next, following: 1 };
  }
  const width = next === 'u' ? 4 : 8;
  const digits = raw.slice(backslash + 2, backslash + 2 + width);
  const code = Number.parseInt(digits, 16);
  return {
    text: Number.isNaN(code) ? '' : String.fromCodePoint(code),
    following: 1 + width,
  };
}

function unescape(raw: string): string {
  let out = '';
  let skip = 0;
  for (let i = 0; i < raw.length; i += 1) {
    if (skip > 0) {
      skip -= 1;
      continue;
    }
    const c = raw.charAt(i);
    if (c !== '\\') {
      out += c;
      continue;
    }
    const escape = escapeAt(raw, i);
    out += escape.text;
    skip = escape.following;
  }
  return out;
}

type PartsBuilder = {
  readonly parts: TemplatePart[];
  literal: string;
  line: number;
};

function flushLiteral(builder: PartsBuilder): void {
  if (builder.literal !== '') builder.parts.push(unescape(builder.literal));
  builder.literal = '';
}

// Records the interpolation that opens at `start` and returns the index just
// past its closing brace.
function interpolationPart(
  body: string,
  start: number,
  builder: PartsBuilder
): number {
  const end = interpolationEnd(body, start + 2);
  flushLiteral(builder);
  builder.parts.push({
    source: body.slice(start + 2, end - 1),
    line: builder.line,
  });
  for (const ch of body.slice(start, end)) if (ch === '\n') builder.line += 1;
  return end;
}

// Consumes the template character at `i` and returns how many following
// characters it also consumed.
function templateStep(body: string, i: number, builder: PartsBuilder): number {
  const c = body.charAt(i);
  const marker = body.slice(i, i + 3);
  if (marker === '$${' || marker === '%%{') {
    builder.literal += `${c}{`;
    return 2;
  }
  if (c === '$' && body.charAt(i + 1) === '{') {
    return interpolationPart(body, i, builder) - i - 1;
  }
  if (c === '\n') builder.line += 1;
  builder.literal += c;
  return 0;
}

function templateParts(body: string, firstLine: number): TemplatePart[] {
  const builder: PartsBuilder = { parts: [], literal: '', line: firstLine };
  let skip = 0;
  for (let i = 0; i < body.length; i += 1) {
    if (skip > 0) {
      skip -= 1;
      continue;
    }
    skip = templateStep(body, i, builder);
  }
  flushLiteral(builder);
  return builder.parts;
}

function lexQuoted(s: State): void {
  const startLine = s.line;
  const end = quotedEnd(s.src, s.pos + 1);
  const body = s.src.slice(s.pos + 1, Math.max(s.pos + 1, end - 1));
  for (const ch of s.src.slice(s.pos, end)) if (ch === '\n') s.line += 1;
  s.pos = end;
  s.tokens.push({
    type: 'template',
    parts: templateParts(body, startLine),
    line: startLine,
  });
}

function heredocOpener(s: State): { marker: string; indent: boolean } | null {
  const m = /^<<(-?)([A-Za-z_][A-Za-z0-9_]*)\r?\n/.exec(s.src.slice(s.pos));
  const marker = m?.[2];
  if (m === null || marker === undefined) return null;
  return { marker, indent: m[1] === '-' };
}

function leadingWidth(line: string): number {
  return line.length - line.trimStart().length;
}

function heredocText(bodyLines: readonly string[], indent: boolean): string {
  const trim = indent
    ? Math.min(
        ...bodyLines.filter((l) => l.trim() !== '').map((l) => leadingWidth(l)),
        Number.POSITIVE_INFINITY
      )
    : 0;
  return bodyLines
    .map((l) => (Number.isFinite(trim) ? l.slice(trim) : l))
    .join('\n');
}

function lexHeredoc(s: State, open: { marker: string; indent: boolean }): void {
  const startLine = s.line;
  const lines = s.src.slice(s.pos).split('\n');
  const bodyLines: string[] = [];
  let consumed = 1;
  for (const raw of lines.slice(1)) {
    consumed += 1;
    if (raw.trim() === open.marker) break;
    bodyLines.push(raw.replace(/\r$/, ''));
  }
  s.pos += lines.slice(0, consumed).join('\n').length;
  s.line += consumed - 1;
  const text = heredocText(bodyLines, open.indent);
  s.tokens.push({
    type: 'template',
    parts: templateParts(text === '' ? '' : `${text}\n`, startLine + 1),
    line: startLine,
  });
}

function lexNumber(s: State): void {
  const m = present(
    /^\d+(\.\d+)?([eE][+-]?\d+)?/.exec(s.src.slice(s.pos)),
    'a number literal'
  );
  const text = m[0];
  s.pos += text.length;
  s.tokens.push({ type: 'number', value: Number(text), line: s.line });
}

function lexIdent(s: State): void {
  let end = s.pos;
  for (
    let i = s.pos;
    i < s.src.length && isIdentPart(s.src.charAt(i));
    i += 1
  ) {
    end = i + 1;
  }
  s.tokens.push({
    type: 'ident',
    text: s.src.slice(s.pos, end),
    line: s.line,
  });
  s.pos = end;
}

function lexPunct(s: State): void {
  const three = s.src.slice(s.pos, s.pos + 3);
  const two = s.src.slice(s.pos, s.pos + 2);
  const one = peek(s);
  let text = '';
  if (PUNCT3.includes(three)) text = three;
  else if (PUNCT2.includes(two)) text = two;
  else if (PUNCT1.includes(one)) text = one;
  else
    throw new HclSyntaxError(
      `unexpected character ${JSON.stringify(one)}`,
      s.line
    );
  s.pos += text.length;
  if (text === '(' || text === '[' || text === '{') s.brackets.push(text);
  const opener = CLOSER[text];
  if (opener !== undefined && s.brackets[s.brackets.length - 1] === opener) {
    s.brackets.pop();
  }
  s.tokens.push({ type: 'punct', text, line: s.line });
}

function lexOne(s: State): void {
  const c = peek(s);
  if (c === '"') return lexQuoted(s);
  if (isDigit(c)) return lexNumber(s);
  if (isIdentStart(c)) return lexIdent(s);
  if (c === '<' && peek(s, 1) === '<') {
    const open = heredocOpener(s);
    if (open !== null) return lexHeredoc(s, open);
  }
  lexPunct(s);
}

export function lex(source: string, firstLine = 1): Token[] {
  const s: State = {
    src: source,
    pos: 0,
    line: firstLine,
    tokens: [],
    brackets: [],
  };
  // Every step consumes at least one character, so the loop ends by source length.
  for (let i = 0; i < source.length && s.pos < s.src.length; i += 1) {
    if (!skipTrivia(s)) lexOne(s);
  }
  s.tokens.push({ type: 'eof', line: s.line });
  return s.tokens;
}
