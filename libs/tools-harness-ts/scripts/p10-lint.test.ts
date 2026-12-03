import { expect, test } from 'bun:test';
import {
  debtGrowth,
  isP10Source,
  measureP10,
  p10Violations,
  parseP10Debt,
} from './p10-lint';
import type { P10Exception } from './p10-policy';

const LONG = `function f() {\n${Array.from({ length: 61 }, () => 'run();').join('\n')}\n}`;
const WITH_ASSERTION = 'export const a = JSON.parse("1") as number;';
const WITH_EVAL = 'eval("1");';

function source(path: string, text: string) {
  return { path, text };
}

test('clean source produces no violations', () => {
  expect(
    p10Violations({
      sources: [source('pkgs/a/src/a.ts', 'export const a = 1;')],
      debt: {},
    })
  ).toEqual([]);
});

test('an unrecorded violation names the rule, the line and the remedy', () => {
  const [issue] = p10Violations({
    sources: [source('pkgs/a/src/a.ts', WITH_EVAL)],
    debt: {},
  });
  expect(issue).toContain('pkgs/a/src/a.ts:1');
  expect(issue).toContain('P10-1-DYNAMIC-CODE');
  expect(issue).toContain('Write the code that runs');
});

test('recorded debt is exact: matching passes', () => {
  expect(
    p10Violations({
      sources: [source('pkgs/a/src/a.ts', WITH_ASSERTION)],
      debt: { 'P10-7-TYPE-ASSERTION': { 'pkgs/a/src/a.ts': 1 } },
    })
  ).toEqual([]);
});

test('debt that grew fails and lists the new occurrences', () => {
  const issues = p10Violations({
    sources: [
      source('pkgs/a/src/a.ts', `${WITH_ASSERTION}\n${WITH_ASSERTION}`),
    ],
    debt: { 'P10-7-TYPE-ASSERTION': { 'pkgs/a/src/a.ts': 1 } },
  });
  expect(issues[0]).toContain('debt never grows');
  expect(issues.length).toBe(3);
});

test('debt that shrank must be lowered so the room cannot be reused', () => {
  const [issue] = p10Violations({
    sources: [source('pkgs/a/src/a.ts', 'export const a = 1;')],
    debt: { 'P10-7-TYPE-ASSERTION': { 'pkgs/a/src/a.ts': 2 } },
  });
  expect(issue).toContain('stale');
  expect(issue).toContain('delete the entry');
});

test('debt recorded for one file never covers another', () => {
  const issues = p10Violations({
    sources: [
      source('pkgs/a/src/a.ts', WITH_ASSERTION),
      source('pkgs/a/src/b.ts', WITH_ASSERTION),
    ],
    debt: { 'P10-7-TYPE-ASSERTION': { 'pkgs/a/src/a.ts': 1 } },
  });
  expect(issues).toHaveLength(1);
  expect(issues[0]).toContain('pkgs/a/src/b.ts');
});

test('debt never covers a rule that is enforced at zero', () => {
  const issues = p10Violations({
    sources: [source('pkgs/a/src/a.ts', WITH_EVAL)],
    debt: { 'P10-1-DYNAMIC-CODE': { 'pkgs/a/src/a.ts': 1 } },
  });
  expect(issues.some((issue) => issue.includes('enforced at zero'))).toBe(true);
});

test('debt naming a file that is gone fails', () => {
  const issues = p10Violations({
    sources: [],
    debt: { 'P10-7-TYPE-ASSERTION': { 'pkgs/a/src/gone.ts': 1 } },
  });
  expect(issues[0]).toContain('gone.ts');
});

test('a function over the size limit is a violation without debt', () => {
  const issues = p10Violations({
    sources: [source('pkgs/a/src/a.ts', LONG)],
    debt: {},
  });
  expect(issues[0]).toContain('P10-4-FUNCTION-LINES');
});

const EXCEPTION: P10Exception = {
  rule: 'P10-1-DYNAMIC-CODE',
  path: 'pkgs/a/src/a.ts',
  count: 1,
  reason: 'fixture',
};

test('an audited exception covers exactly the declared occurrences', () => {
  const ok = p10Violations({
    sources: [source('pkgs/a/src/a.ts', WITH_EVAL)],
    debt: {},
    exceptions: [EXCEPTION],
  });
  expect(ok).toEqual([]);
  const more = p10Violations({
    sources: [source('pkgs/a/src/a.ts', `${WITH_EVAL}\n${WITH_EVAL}`)],
    debt: {},
    exceptions: [EXCEPTION],
  });
  expect(more[0]).toContain(
    'exception covers 1 occurrences but the file has 2'
  );
  const fewer = p10Violations({
    sources: [source('pkgs/a/src/a.ts', 'export const a = 1;')],
    debt: {},
    exceptions: [EXCEPTION],
  });
  expect(fewer[0]).toContain('has 0');
});

test('an exception for one rule does not cover another rule in the same file', () => {
  const issues = p10Violations({
    sources: [source('pkgs/a/src/a.ts', `${WITH_EVAL}\nlet x = 1;`)],
    debt: {},
    exceptions: [EXCEPTION],
  });
  expect(issues.some((issue) => issue.includes('P10-6-MODULE-MUTABLE'))).toBe(
    true
  );
});

test('only the prefixes the caller passes are excluded', () => {
  const vendor = ['.agents/skills/vendor/'];
  expect(isP10Source('.agents/skills/vendor/run.ts', vendor)).toBe(false);
  expect(isP10Source('.agents/skills/own/run.mjs', vendor)).toBe(true);
  expect(isP10Source('.agents/skills/vendor/run.ts')).toBe(true);
  expect(isP10Source('pkgs/a/src/a.tsx')).toBe(true);
  for (const path of ['a.js', 'a.mjs', 'a.cjs', 'a.mts', 'a.cts', 'a.jsx'])
    expect(isP10Source(path)).toBe(true);
  expect(isP10Source('a.json')).toBe(false);
});

test('a debt file must be a map of rules to positive file counts', () => {
  expect(() => parseP10Debt('[]')).toThrow();
  expect(() => parseP10Debt('{"P10-7-NON-NULL": []}')).toThrow();
  expect(() => parseP10Debt('{"P10-7-NON-NULL": {"a.ts": 0}}')).toThrow();
  expect(() => parseP10Debt('{"P10-7-NON-NULL": {"a.ts": 1.5}}')).toThrow();
  expect(parseP10Debt('{"P10-7-NON-NULL": {"a.ts": 2}}')).toEqual({
    'P10-7-NON-NULL': { 'a.ts': 2 },
  });
});

test('measuring reports counts per rule and file', () => {
  expect(
    measureP10([
      source('pkgs/a/src/a.ts', `${WITH_ASSERTION}\n${WITH_ASSERTION}`),
    ])
  ).toEqual({ 'P10-7-TYPE-ASSERTION': { 'pkgs/a/src/a.ts': 2 } });
});

test('debt growth is any count above the base, including a new entry', () => {
  const base = { 'P10-7-NON-NULL': { 'a.ts': 2, 'b.ts': 1 } };
  expect(debtGrowth(base, base)).toEqual([]);
  expect(debtGrowth(base, { 'P10-7-NON-NULL': { 'a.ts': 1 } })).toEqual([]);
  expect(debtGrowth(base, { 'P10-7-NON-NULL': { 'a.ts': 3 } })).toEqual([
    'a.ts: P10-7-NON-NULL debt grows from 2 to 3',
  ]);
  expect(debtGrowth(base, { 'P10-7-ANY': { 'c.ts': 1 } })).toEqual([
    'c.ts: P10-7-ANY debt grows from 0 to 1',
  ]);
});
