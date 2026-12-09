import type { Sql } from '@pkgs/sql-root-shared-ts/sql';

import { parseSqlAst } from './classify';
import { injectInsert, injectUpdate } from './managed-columns';
import type { MutationEnv } from './mutations-types';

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
