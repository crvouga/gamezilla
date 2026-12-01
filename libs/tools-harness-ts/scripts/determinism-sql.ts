import { findNondeterministicSql } from '@pkgs/sql-client-root-shared-ts/agnostic-sql';
import ts from 'typescript';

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

export function nondeterministicSqlLiterals(
  path: string,
  text: string
): readonly SqlViolation[] {
  const source = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true);
  const found: SqlViolation[] = [];
  const visit = (node: ts.Node): void => {
    const sql = literalText(node);
    if (sql !== undefined && STATEMENT.test(sql) && CLAUSE.test(sql)) {
      const kind = findNondeterministicSql(sql);
      if (kind !== null)
        found.push({
          path,
          line:
            source.getLineAndCharacterOfPosition(node.getStart(source)).line +
            1,
          kind,
        });
      if (ts.isTemplateExpression(node)) return;
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}
