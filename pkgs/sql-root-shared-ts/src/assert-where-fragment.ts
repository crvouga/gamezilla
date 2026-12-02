import { assert } from '@pkgs/assert-root-shared-ts/singleton';

// A single- or double-quoted SQL literal; a doubled quote inside is an escape.
// An unterminated literal runs to the end of the fragment.
const STRING_LITERAL = /'(?:[^']|'')*'?|"(?:[^"]|"")*"?/g;

export function countSqlPlaceholders(sql: string): number {
  return stripStringLiterals(sql).split('?').length - 1;
}

function stripStringLiterals(sql: string): string {
  return sql.replace(STRING_LITERAL, 'S');
}

export type WhereFragment = { sql: string; params: unknown[] };

const BAD_EMPTY_PARENS = /(?<![A-Za-z0-9_])\(\s*\)/;

function assertNoBadListShape(
  stripped: string,
  sql: string,
  context?: Record<string, unknown>
): void {
  assert.ok(
    !BAD_EMPTY_PARENS.test(stripped),
    'WhereFragment: empty parentheses (likely empty IN () list)',
    { ...context, sql }
  );
  assert.ok(
    !/\?\s*\?/.test(stripped),
    'WhereFragment: adjacent ? placeholders without separator',
    { ...context, sql }
  );
  assert.ok(
    !/,\s*\)/.test(stripped),
    'WhereFragment: trailing comma before closing paren',
    { ...context, sql }
  );
  assert.ok(
    !/\(\s*,/.test(stripped),
    'WhereFragment: leading comma after opening paren',
    { ...context, sql }
  );
  assert.ok(
    !/,\s*,/.test(stripped),
    'WhereFragment: doubled comma in expression list',
    { ...context, sql }
  );
}

function assertNoStatementBoundary(
  stripped: string,
  sql: string,
  context?: Record<string, unknown>
): void {
  assert.ok(
    !stripped.includes(';'),
    'WhereFragment: semicolons forbidden in interpolated fragment',
    { ...context, sql }
  );
  assert.ok(
    !stripped.includes('--'),
    'WhereFragment: line comments forbidden in interpolated fragment',
    { ...context, sql }
  );
  assert.ok(
    !stripped.includes('/*'),
    'WhereFragment: block comments forbidden in interpolated fragment',
    { ...context, sql }
  );
}

function assertBalancedParens(
  stripped: string,
  sql: string,
  context?: Record<string, unknown>
): void {
  let depth = 0;
  for (let i = 0; i < stripped.length; i++) {
    const c = stripped[i];
    if (c === '(') depth++;
    else if (c === ')') depth--;
    assert.ok(
      depth >= 0,
      'WhereFragment: unbalanced parentheses (extra closing paren)',
      { ...context, sql, position: i }
    );
  }
  assert.ok(
    depth === 0,
    'WhereFragment: unbalanced parentheses (unclosed open paren)',
    { ...context, sql, unclosed: depth }
  );
}

export function assertWhereFragment(
  fragment: WhereFragment,
  context?: Record<string, unknown>
): asserts fragment is WhereFragment {
  assert.ok(
    typeof fragment === 'object' && fragment !== null,
    'WhereFragment: not an object',
    { ...context, fragment }
  );
  assert.string(fragment.sql, 'WhereFragment: sql must be string', {
    ...context,
    fragment,
  });
  assert.array(fragment.params, 'WhereFragment: params must be array', {
    ...context,
    fragment,
  });

  const sql = fragment.sql;
  assert.ok(sql.trim().length > 0, 'WhereFragment: sql must not be empty', {
    ...context,
    fragment,
  });

  assert.equals(
    countSqlPlaceholders(sql),
    fragment.params.length,
    'WhereFragment: ? placeholder count does not match params length',
    { ...context, sql, params: fragment.params }
  );

  const stripped = stripStringLiterals(sql);
  assertNoBadListShape(stripped, sql, context);
  assertNoStatementBoundary(stripped, sql, context);
  assertBalancedParens(stripped, sql, context);
}
