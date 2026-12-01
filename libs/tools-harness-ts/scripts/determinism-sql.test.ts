import { expect, test } from 'bun:test';
import { nondeterministicSqlLiterals } from './determinism-sql';

function kinds(text: string): string[] {
  return nondeterministicSqlLiterals('src/a.ts', text).map((use) => use.kind);
}

test('SQL in a string, a template or a tagged template is read for time, ids and randomness', () => {
  expect(kinds('const q = "UPDATE t SET at = now() WHERE id = ?";')).toEqual([
    'now()',
  ]);
  expect(
    kinds('const q = sql`INSERT INTO t (id) VALUES (gen_random_uuid())`;')
  ).toEqual(['database-generated id function']);
  expect(
    kinds('const q = sql`SELECT id FROM t WHERE x = ${v} ORDER BY random()`;')
  ).toEqual(['random()']);
});

test('the line of the literal is reported', () => {
  expect(
    nondeterministicSqlLiterals(
      'src/a.ts',
      'const a = 1;\nconst q = "SELECT current_timestamp FROM t";'
    )[0]
  ).toEqual({
    path: 'src/a.ts',
    line: 2,
    kind: 'CURRENT_TIMESTAMP / CURRENT_DATE / CURRENT_TIME',
  });
});

test('bound values, prose and non-SQL strings are left alone', () => {
  expect(
    kinds('const q = sql`INSERT INTO t (id, at) VALUES (${id}, ${at})`;')
  ).toEqual([]);
  expect(
    kinds('const s = "right now() is a function in other languages";')
  ).toEqual([]);
  expect(kinds('const s = "SELECT a thing from the menu";')).toEqual([]);
});
