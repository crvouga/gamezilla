import type { RawValue } from '@pkgs/sql-root-shared-ts/sql';
import { Sql } from '@pkgs/sql-root-shared-ts/sql';
import type { MutationEnv } from './mutations-types';

const MANAGED_INSERT = ['id', 'created_at', 'updated_at'] as const;
const VALUES_OPEN_RE = /\)\s*VALUES\s*\(/i;
const WRITE_KEYWORD_RE = /\b(?:INSERT|UPDATE|DELETE)\b/i;
const IDENT_RE = /^[a-zA-Z_][a-zA-Z0-9_]*$/;
const DELETE_RE =
  /^DELETE\s+FROM\s+(?:"([a-zA-Z_][a-zA-Z0-9_]*)"|([a-zA-Z_][a-zA-Z0-9_]*))\b/i;
const UPDATE_RE =
  /^UPDATE\s+(?:"([a-zA-Z_][a-zA-Z0-9_]*)"|([a-zA-Z_][a-zA-Z0-9_]*))\s+SET\b/i;
const INSERT_RE =
  /^INSERT\s+(?:OR\s+(?:ABORT|FAIL|IGNORE|REPLACE|ROLLBACK)\s+)?INTO\s+(?:"([a-zA-Z_][a-zA-Z0-9_]*)"|([a-zA-Z_][a-zA-Z0-9_]*))\s*\(([^()]+)\)\s*VALUES\s*\(/i;
const UPSERT_RE = /\bON\s+(?:CONFLICT|DUPLICATE\s+KEY)\b/i;

export type FastClassifiedStatement =
  | { readonly kind: 'read' }
  | { readonly kind: 'delete'; readonly table: string }
  | {
      readonly kind: 'write';
      readonly table: string;
      readonly op: 'insert' | 'upsert';
      readonly cols: readonly string[];
    }
  | { readonly kind: 'write'; readonly table: string; readonly op: 'update' };

type AstNode = Record<string, unknown>;

function isAstNode(v: unknown): v is AstNode {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

function asNode(v: unknown): AstNode | undefined {
  return isAstNode(v) ? v : undefined;
}

function columnNameOf(col: unknown): string | undefined {
  if (typeof col === 'string') return col;
  const c = asNode(col);
  if (c === undefined) return undefined;
  if (typeof c['value'] === 'string') return c['value'];
  const expr = asNode(c['expr']);
  if (expr?.['type'] === 'column_ref' && typeof expr['column'] === 'string') {
    return expr['column'];
  }
  return typeof c['column'] === 'string' ? c['column'] : undefined;
}

function columnNames(columns: unknown): string[] {
  if (columns === '*') return ['*'];
  if (!Array.isArray(columns)) return [];
  return columns
    .map(columnNameOf)
    .filter((name): name is string => name !== undefined);
}

function setColumnNameOf(item: unknown): string | undefined {
  const node = asNode(item);
  if (node === undefined) return undefined;
  const col = node['column'];
  if (typeof col === 'string') return col;
  const colNode = asNode(col);
  return typeof colNode?.['column'] === 'string'
    ? colNode['column']
    : undefined;
}

function setColumnNames(set: unknown): string[] {
  if (!Array.isArray(set)) return [];
  return set
    .map(setColumnNameOf)
    .filter((name): name is string => name !== undefined);
}

function sqlWithValues<T = void>(
  text: string,
  values: readonly RawValue[]
): Sql<T> {
  const parts = text.split('?');
  if (parts.length !== values.length + 1) {
    throw new Error(
      `injectManagedColumns: placeholder count ${String(parts.length - 1)} !== values ${String(values.length)}`
    );
  }
  return new Sql<T>(parts, [...values]);
}

type ValuesTuples = {
  readonly open: number;
  readonly closes: readonly number[];
};

type TupleScanState = {
  depth: number;
  inQuote: boolean;
  skipNext: boolean;
  afterComma: boolean;
};

function parenDelta(ch: string | undefined): number {
  if (ch === '(') return 1;
  if (ch === ')') return -1;
  return 0;
}

function stepQuotedChar(
  text: string,
  index: number,
  state: TupleScanState
): void {
  if (text[index] !== "'") return;
  if (text[index + 1] === "'") {
    state.skipNext = true;
    return;
  }
  state.inQuote = false;
}

function stepInsideTuple(
  ch: string | undefined,
  index: number,
  state: TupleScanState,
  closes: number[]
): void {
  if (ch === "'") {
    state.inQuote = true;
    return;
  }
  state.depth += parenDelta(ch);
  if (state.depth === 0) {
    closes.push(index);
    state.afterComma = false;
  }
}

function stepBetweenTuples(
  ch: string | undefined,
  state: TupleScanState
): boolean {
  if (ch !== undefined && /\s/.test(ch)) return true;
  if (ch === ',' && !state.afterComma) {
    state.afterComma = true;
    return true;
  }
  if (ch === '(' && state.afterComma) {
    state.depth = 1;
    return true;
  }
  return false;
}

function stepTupleScan(
  text: string,
  index: number,
  state: TupleScanState,
  closes: number[]
): boolean {
  if (state.skipNext) {
    state.skipNext = false;
    return true;
  }
  if (state.inQuote) {
    stepQuotedChar(text, index, state);
    return true;
  }
  if (state.depth > 0) {
    stepInsideTuple(text[index], index, state, closes);
    return true;
  }
  return stepBetweenTuples(text[index], state);
}

function valuesTuples(text: string): ValuesTuples | null {
  const valuesOpen = text.search(VALUES_OPEN_RE);
  if (valuesOpen < 0) return null;
  const match = VALUES_OPEN_RE.exec(text.slice(valuesOpen));
  if (match === null) return null;
  const start = valuesOpen + match.index + match[0].length - 1;
  const closes: number[] = [];
  const state: TupleScanState = {
    depth: 0,
    inQuote: false,
    skipNext: false,
    afterComma: true,
  };
  for (let i = start; i < text.length; i++) {
    if (!stepTupleScan(text, i, state, closes)) break;
  }
  return closes.length === 0 ? null : { open: valuesOpen, closes };
}

function managedInsertValues(
  missing: readonly string[],
  env: MutationEnv
): RawValue[] {
  const nowIso = env.now().toISOString();
  return missing.map((col) => (col === 'id' ? env.createId() : nowIso));
}

function injectInsert<T>(
  query: Sql<T>,
  env: MutationEnv,
  cols: readonly string[]
): Sql<T> {
  const missing = MANAGED_INSERT.filter((c) => !cols.includes(c));
  if (missing.length === 0) return query;

  const text = query.sql;
  const tuples = valuesTuples(text);
  if (tuples === null) return query;

  const colSuffix = `, ${missing.join(', ')}`;
  const valSuffix = `, ${missing.map(() => '?').join(', ')}`;
  const textParts: string[] = [text.slice(0, tuples.open), colSuffix];
  const nextValues: RawValue[] = [];
  let cursor = tuples.open;
  let valueCursor = 0;

  for (const close of tuples.closes) {
    const segment = text.slice(cursor, close);
    const placeholders = segment.split('?').length - 1;
    textParts.push(segment, valSuffix);
    nextValues.push(
      ...query.values.slice(valueCursor, valueCursor + placeholders),
      ...managedInsertValues(missing, env)
    );
    valueCursor += placeholders;
    cursor = close;
  }

  textParts.push(text.slice(cursor));
  nextValues.push(...query.values.slice(valueCursor));
  return sqlWithValues<T>(textParts.join(''), nextValues);
}

function injectUpdate<T>(
  query: Sql<T>,
  env: MutationEnv,
  setCols: readonly string[]
): Sql<T> {
  const text = query.sql;
  if (setCols.includes('updated_at') || /\bupdated_at\s*=/i.test(text)) {
    return query;
  }
  const nowIso = env.now().toISOString();
  const setMatch = text.match(/\bSET\b/i);
  if (setMatch === null || setMatch.index === undefined) return query;
  const insertAt = setMatch.index + setMatch[0].length;
  const nextText = `${text.slice(0, insertAt)} updated_at = ?,${text.slice(insertAt)}`;
  return sqlWithValues<T>(nextText, [nowIso, ...query.values]);
}

function unquoteIdent(rawCol: string): string | null {
  const trimmed = rawCol.trim();
  const inner =
    trimmed.startsWith('"') && trimmed.endsWith('"')
      ? trimmed.slice(1, -1)
      : trimmed;
  return IDENT_RE.test(inner) ? inner : null;
}

function parseColumnList(rawList: string): readonly string[] | null {
  const cols: string[] = [];
  for (const part of rawList.split(',')) {
    const col = unquoteIdent(part);
    if (col === null) return null;
    cols.push(col);
  }
  return cols.length > 0 ? cols : null;
}

function classifyFastInsert(
  trimmed: string,
  template: string
): FastClassifiedStatement | null {
  const match = INSERT_RE.exec(trimmed);
  if (match === null) return null;
  const table = match[1] ?? match[2];
  const rawCols = match[3];
  if (table === undefined || rawCols === undefined) return null;
  const cols = parseColumnList(rawCols);
  if (cols === null) return null;
  return {
    kind: 'write',
    table,
    op: UPSERT_RE.test(template) ? 'upsert' : 'insert',
    cols,
  };
}

export function classifyMutationSqlFast(
  query: Pick<Sql<unknown>, 'strings'>
): FastClassifiedStatement | null {
  const template = query.strings.join(' ');
  const trimmed = template.trimStart();
  if (/^SELECT\b/i.test(trimmed)) {
    return WRITE_KEYWORD_RE.test(template) ? null : { kind: 'read' };
  }
  const del = DELETE_RE.exec(trimmed);
  if (del !== null) {
    const table = del[1] ?? del[2];
    return table === undefined ? null : { kind: 'delete', table };
  }
  const upd = UPDATE_RE.exec(trimmed);
  if (upd !== null) {
    const table = upd[1] ?? upd[2];
    return table === undefined ? null : { kind: 'write', table, op: 'update' };
  }
  return classifyFastInsert(trimmed, template);
}

export function injectManagedColumnsFast<T>(
  query: Sql<T>,
  env: MutationEnv,
  classified: Extract<FastClassifiedStatement, { readonly kind: 'write' }>
): Sql<T> {
  if (classified.op === 'update') {
    return injectUpdate(query, env, []);
  }
  return injectInsert(query, env, classified.cols);
}

export function injectManagedColumnsFromAst<T>(
  query: Sql<T>,
  env: MutationEnv,
  op: 'insert' | 'upsert' | 'update',
  ast: AstNode | undefined
): Sql<T> {
  if (ast === undefined) return query;
  if (op === 'update') {
    return injectUpdate(query, env, setColumnNames(ast['set']));
  }
  return injectInsert(query, env, columnNames(ast['columns']));
}

export function hasReturningClauseFast(query: Sql<unknown>): boolean {
  return /\bRETURNING\b/i.test(query.sql);
}
