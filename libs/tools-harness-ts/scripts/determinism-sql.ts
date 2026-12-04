import { findNondeterministicSql } from '@pkgs/sql-client-root-shared-ts/agnostic-sql';
import ts from 'typescript';

const MAX_SYNTAX_NODES = 5_000_000;

function childrenOf(node: ts.Node): ts.Node[] {
  const children: ts.Node[] = [];
  ts.forEachChild(node, (child) => {
    children.push(child);
  });
  return children;
}

export function walkSyntax(
  root: ts.Node,
  visit: (node: ts.Node) => void,
  descend: (node: ts.Node) => boolean = () => true
): void {
  const pending: ts.Node[] = [root];
  for (let visits = 0; visits < MAX_SYNTAX_NODES; visits++) {
    const next = pending.pop();
    if (next === undefined) return;
    visit(next);
    if (descend(next)) {
      for (const child of childrenOf(next).reverse()) pending.push(child);
    }
  }
  if (pending.length === 0) return;
  throw new Error(
    `syntax tree exceeds ${String(MAX_SYNTAX_NODES)} nodes; the scan cannot establish its result`
  );
}

export type SqlViolation = {
  readonly path: string;
  readonly line: number;
  readonly kind: string;
};

const STATEMENT =
  /^\s*(?:select|insert|update|delete|with|create|alter|replace)\b/i;
const CLAUSE = /\b(?:from|into|set|table|values|where|trigger)\b/i;

function literalText(node: ts.Node): string | undefined {
  if (ts.isStringLiteralLike(node)) return node.text;
  if (ts.isTemplateExpression(node))
    return [
      node.head.text,
      ...node.templateSpans.map((span) => ` ? ${span.literal.text}`),
    ].join('');
  return undefined;
}

function sqlStatement(node: ts.Node): string | undefined {
  const sql = literalText(node);
  return sql !== undefined && STATEMENT.test(sql) && CLAUSE.test(sql)
    ? sql
    : undefined;
}

function violationAt(
  source: ts.SourceFile,
  path: string,
  node: ts.Node
): SqlViolation | undefined {
  const sql = sqlStatement(node);
  if (sql === undefined) return undefined;
  const kind = findNondeterministicSql(sql);
  if (kind === null) return undefined;
  const line = source.getLineAndCharacterOfPosition(node.getStart(source)).line;
  return { path, line: line + 1, kind };
}

export function nondeterministicSqlLiterals(
  path: string,
  text: string
): readonly SqlViolation[] {
  const source = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true);
  const found: SqlViolation[] = [];
  walkSyntax(
    source,
    (node) => {
      const violation = violationAt(source, path, node);
      if (violation !== undefined) found.push(violation);
    },
    (node) =>
      !(ts.isTemplateExpression(node) && sqlStatement(node) !== undefined)
  );
  return found;
}
