import { present } from '@pkgs/assert-root-shared-ts/present';
import type {
  CodeToken,
  CodeTokenKind,
} from '@pkgs/ui-root-shared-ts/code-editor-types';
import type { SqlDialect } from './sql-dialect';
import { sqlKeywordSet } from './sql-dialect';

export type SqlStatementKind = 'rows' | 'changes';

const ROWS_HEAD =
  /^(select|with|values|pragma|explain|show|table|returning)\b/i;

type Scanned = { readonly token: CodeToken; readonly end: number };

export function tokenizeSql(
  src: string,
  dialect: SqlDialect
): readonly CodeToken[] {
  const keywords = sqlKeywordSet(dialect);
  const out: CodeToken[] = [];
  let i = 0;
  for (let step = 0; step < src.length && i < src.length; step++) {
    const next = nextToken(src, i, keywords);
    if (next === null) {
      i += 1;
      continue;
    }
    out.push(next.token);
    i = next.end;
  }
  return out;
}

function scanned(kind: CodeTokenKind, start: number, end: number): Scanned {
  return { token: { kind, start, end }, end };
}

function nextToken(
  src: string,
  i: number,
  keywords: ReadonlySet<string>
): Scanned | null {
  const ch = present(src[i], 'src[i]');
  if (/\s/.test(ch)) return null;
  return (
    tryCommentToken(src, i) ??
    tryQuotedToken(src, i) ??
    tryNumberToken(src, i) ??
    tryParamToken(src, i) ??
    tryWordToken(src, i, keywords) ??
    tryOperatorToken(src, i) ??
    scanned('punctuation', i, i + 1)
  );
}

function tryCommentToken(src: string, i: number): Scanned | null {
  const ch = present(src[i], 'src[i]');
  if (ch === '-' && src[i + 1] === '-')
    return scanned('comment', i, consumeLineComment(src, i));
  if (ch === '/' && src[i + 1] === '*')
    return scanned('comment', i, consumeBlockComment(src, i));
  return null;
}

function tryQuotedToken(src: string, i: number): Scanned | null {
  const ch = present(src[i], 'src[i]');
  if (ch !== "'" && ch !== '"' && ch !== '`') return null;
  const kind: CodeTokenKind = ch === "'" ? 'string' : 'identifier';
  return scanned(kind, i, consumeQuoted(src, i, ch));
}

function tryNumberToken(src: string, i: number): Scanned | null {
  const ch = present(src[i], 'src[i]');
  const startsNumber = isDigit(ch) || (ch === '.' && isDigit(src[i + 1] ?? ''));
  if (!startsNumber) return null;
  return scanned('number', i, consumeNumber(src, i));
}

function tryParamToken(src: string, i: number): Scanned | null {
  const ch = present(src[i], 'src[i]');
  const startsParam = ch === '?' || (ch === '$' && isDigit(src[i + 1] ?? ''));
  if (!startsParam) return null;
  return scanned('param', i, consumeParam(src, i));
}

function tryWordToken(
  src: string,
  i: number,
  keywords: ReadonlySet<string>
): Scanned | null {
  const ch = present(src[i], 'src[i]');
  if (!isIdentStart(ch)) return null;
  const end = consumeIdent(src, i);
  const word = src.slice(i, end).toLowerCase();
  const kind: CodeTokenKind = keywords.has(word) ? 'keyword' : 'identifier';
  return scanned(kind, i, end);
}

function tryOperatorToken(src: string, i: number): Scanned | null {
  const ch = present(src[i], 'src[i]');
  if (!isOperatorChar(ch)) return null;
  return scanned('operator', i, consumeOperator(src, i));
}

export function splitSqlStatements(src: string): readonly string[] {
  const parts: string[] = [];
  let start = 0;
  let i = 0;
  for (let step = 0; step < src.length && i < src.length; step++) {
    const skipped = skipOpaqueSpan(src, i);
    if (skipped !== null) {
      i = skipped;
      continue;
    }
    if (src[i] === ';') {
      pushTrimmed(parts, src.slice(start, i));
      i += 1;
      start = i;
      continue;
    }
    i += 1;
  }
  pushTrimmed(parts, src.slice(start));
  return parts;
}

function pushTrimmed(parts: string[], raw: string): void {
  const part = raw.trim();
  if (part.length > 0) parts.push(part);
}

function skipOpaqueSpan(src: string, i: number): number | null {
  const ch = present(src[i], 'src[i]');
  if (ch === '-' && src[i + 1] === '-') return consumeLineComment(src, i);
  if (ch === '/' && src[i + 1] === '*') return consumeBlockComment(src, i);
  if (ch === "'" || ch === '"' || ch === '`') return consumeQuoted(src, i, ch);
  return null;
}

export function classifySqlStatement(stmt: string): SqlStatementKind {
  const stripped = stripLeadingTrivia(stmt).trimStart();
  return ROWS_HEAD.test(stripped) ? 'rows' : 'changes';
}

function stripLeadingTrivia(src: string): string {
  let i = 0;
  for (let step = 0; step < src.length; step++) {
    const next = leadingTriviaEnd(src, i);
    if (next === null) break;
    i = next;
  }
  return src.slice(i);
}

function leadingTriviaEnd(src: string, i: number): number | null {
  const ch = present(src[i], 'src[i]');
  if (/\s/.test(ch)) return i + 1;
  if (ch === '-' && src[i + 1] === '-') return consumeLineComment(src, i);
  if (ch === '/' && src[i + 1] === '*') return consumeBlockComment(src, i);
  return null;
}

function scanEnd(
  src: string,
  from: number,
  accepts: (ch: string) => boolean
): number {
  for (let j = from; j < src.length; j++) {
    if (!accepts(present(src[j], 'src[j]'))) return j;
  }
  return src.length;
}

function consumeLineComment(src: string, i: number): number {
  return scanEnd(src, i + 2, (ch) => ch !== '\n');
}

function consumeBlockComment(src: string, i: number): number {
  for (let j = i + 2; j < src.length; j++) {
    if (src[j] === '*' && src[j + 1] === '/') return j + 2;
  }
  return src.length;
}

function consumeQuoted(src: string, i: number, quote: string): number {
  let j = i + 1;
  for (let step = 0; step < src.length && j < src.length; step++) {
    if (src[j] !== quote) {
      j += 1;
      continue;
    }
    if (src[j + 1] !== quote) return j + 1;
    j += 2;
  }
  return j;
}

function consumeNumber(src: string, i: number): number {
  return scanEnd(src, i, (ch) => isDigit(ch) || ch === '.');
}

function consumeParam(src: string, i: number): number {
  if (src[i] === '?') return i + 1;
  return scanEnd(src, i + 1, isDigit);
}

function consumeIdent(src: string, i: number): number {
  return scanEnd(src, i + 1, isIdentCont);
}

function consumeOperator(src: string, i: number): number {
  const two = src.slice(i, i + 2);
  if (
    two === '<=' ||
    two === '>=' ||
    two === '<>' ||
    two === '!=' ||
    two === '||' ||
    two === '->' ||
    two === '=>'
  ) {
    return i + 2;
  }
  return i + 1;
}

function isDigit(ch: string): boolean {
  return ch >= '0' && ch <= '9';
}

function isIdentStart(ch: string): boolean {
  return (ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z') || ch === '_';
}

function isIdentCont(ch: string): boolean {
  return isIdentStart(ch) || isDigit(ch) || ch === '$';
}

function isOperatorChar(ch: string): boolean {
  return '=<>!+-*/%|&^~'.includes(ch);
}
