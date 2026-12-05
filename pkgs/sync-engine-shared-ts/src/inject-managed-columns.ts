import type { RawValue } from '@pkgs/sql-root-shared-ts/sql';
import { Sql } from '@pkgs/sql-root-shared-ts/sql';

import { parseSqlAst } from './classify';
import type { MutationEnv } from './mutations-types';

const MANAGED_INSERT = ['id', 'created_at', 'updated_at'] as const;

const VALUES_OPEN_RE = /\)\s*VALUES\s*\(/i;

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

type ValuesTupleBounds = {
  readonly open: number;
  readonly close: number;
};

function parenDelta(ch: string | undefined): number {
  if (ch === '(') return 1;
  if (ch === ')') return -1;
  return 0;
}

function closingParenIndex(text: string, open: number): number {
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    depth += parenDelta(text[i]);
    if (depth === 0 && text[i] === ')') return i;
  }
  return -1;
}

function valuesTupleBounds(text: string): ValuesTupleBounds | null {
  const valuesOpen = text.search(VALUES_OPEN_RE);
  if (valuesOpen < 0) return null;
  const match = VALUES_OPEN_RE.exec(text.slice(valuesOpen));
  if (match === null) return null;
  const parenOpen = valuesOpen + match.index + match[0].length - 1;
  const close = closingParenIndex(text, parenOpen);
  return close < 0 ? null : { open: valuesOpen, close };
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

  const extraValues = managedInsertValues(missing, env);
  const text = query.sql;
  const bounds = valuesTupleBounds(text);
  if (bounds === null) return query;

  const head = text.slice(0, bounds.open);
  const mid = text.slice(bounds.open, bounds.close);
  const tail = text.slice(bounds.close);
  const colSuffix = `, ${missing.join(', ')}`;
  const valSuffix = `, ${missing.map(() => '?').join(', ')}`;
  const nextText = `${head}${colSuffix}${mid}${valSuffix}${tail}`;
  const insertionIndex = text.slice(0, bounds.close).split('?').length - 1;
  return sqlWithValues<T>(nextText, [
    ...query.values.slice(0, insertionIndex),
    ...extraValues,
    ...query.values.slice(insertionIndex),
  ]);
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

export function injectManagedColumns<T>(
  query: Sql<T>,
  env: MutationEnv,
  op: 'insert' | 'upsert' | 'update'
): Sql<T> {
  const ast = parseSqlAst(query);
  if (ast === undefined) return query;
  if (op === 'update') {
    return injectUpdate(query, env, setColumnNames(ast['set']));
  }
  return injectInsert(query, env, columnNames(ast['columns']));
}
