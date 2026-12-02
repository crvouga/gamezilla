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

function stringField(node: AstNode, key: string): string | undefined {
  const value = node[key];
  return typeof value === 'string' ? value : undefined;
}

function columnNameOf(col: unknown): string | undefined {
  if (col === '*') return '*';
  if (typeof col === 'string') return col;
  const c = asNode(col);
  if (c === undefined) return undefined;
  const valueName = stringField(c, 'value');
  if (valueName !== undefined) return valueName;
  const expr = asNode(c['expr']);
  if (expr?.['type'] === 'column_ref' && typeof expr['column'] === 'string') {
    return expr['column'];
  }
  return stringField(c, 'column');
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
  return colNode === undefined ? undefined : stringField(colNode, 'column');
}

function setColumnNames(set: unknown): string[] {
  if (!Array.isArray(set)) return [];
  return set
    .map(setColumnNameOf)
    .filter((name): name is string => name !== undefined);
}

function sqlWithValues<T>(text: string, values: readonly RawValue[]): Sql<T> {
  const parts = text.split('?');
  if (parts.length !== values.length + 1) {
    throw new Error(
      `injectManagedColumns: placeholder count ${String(parts.length - 1)} !== values ${String(values.length)}`
    );
  }
  return new Sql<T>(parts, [...values]);
}

type ManagedInsertExtras = {
  readonly cols: readonly string[];
  readonly values: readonly RawValue[];
};

function managedInsertExtras(
  missing: readonly string[],
  env: MutationEnv
): ManagedInsertExtras {
  const nowIso = env.now().toISOString();
  return {
    cols: missing,
    values: missing.map((col) => (col === 'id' ? env.createId() : nowIso)),
  };
}

type ValuesListLocation = {
  readonly listClose: number;
  readonly parenOpen: number;
};

function locateValuesList(text: string): ValuesListLocation | undefined {
  const listClose = text.search(VALUES_OPEN_RE);
  if (listClose < 0) return undefined;
  const match = text.slice(listClose).match(VALUES_OPEN_RE);
  if (match === null || match.index === undefined) return undefined;
  return {
    listClose,
    parenOpen: listClose + match.index + match[0].length - 1,
  };
}

function closingParenIndex(text: string, openIndex: number): number {
  let depth = 0;
  for (let i = openIndex; i < text.length; i++) {
    const ch = text[i];
    if (ch === '(') depth++;
    else if (ch === ')') {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function withExtraInsertColumns<T>(
  query: Sql<T>,
  listClose: number,
  valuesClose: number,
  extras: ManagedInsertExtras
): Sql<T> {
  const text = query.sql;
  const head = text.slice(0, listClose);
  const mid = text.slice(listClose, valuesClose);
  const tail = text.slice(valuesClose);
  const colSuffix = `, ${extras.cols.join(', ')}`;
  const valSuffix = `, ${extras.cols.map(() => '?').join(', ')}`;
  const nextText = `${head}${colSuffix}${mid}${valSuffix}${tail}`;
  const insertionIndex = text.slice(0, valuesClose).split('?').length - 1;
  return sqlWithValues<T>(nextText, [
    ...query.values.slice(0, insertionIndex),
    ...extras.values,
    ...query.values.slice(insertionIndex),
  ]);
}

function injectInsert<T>(
  query: Sql<T>,
  env: MutationEnv,
  cols: readonly string[]
): Sql<T> {
  const missing = MANAGED_INSERT.filter((c) => !cols.includes(c));
  if (missing.length === 0) return query;

  const extras = managedInsertExtras(missing, env);
  const location = locateValuesList(query.sql);
  if (location === undefined) return query;
  const valuesClose = closingParenIndex(query.sql, location.parenOpen);
  if (valuesClose < 0) return query;
  return withExtraInsertColumns(query, location.listClose, valuesClose, extras);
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
