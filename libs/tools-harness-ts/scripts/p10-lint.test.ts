import { expect, test } from 'bun:test';
import { isP10Source, measureP10, p10Violations } from './p10-lint';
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
    })
  ).toEqual([]);
});

test('an unrecorded violation names the rule, the line and the remedy', () => {
  const [issue] = p10Violations({
    sources: [source('pkgs/a/src/a.ts', WITH_EVAL)],
  });
  expect(issue).toContain('pkgs/a/src/a.ts:1');
  expect(issue).toContain('P10-1-DYNAMIC-CODE');
  expect(issue).toContain('Write the code that runs');
});

test('a violation is never allowed by a recorded count', () => {
  const issues = p10Violations({
    sources: [
      source('pkgs/a/src/a.ts', `${WITH_ASSERTION}\n${WITH_ASSERTION}`),
    ],
  });
  expect(issues).toHaveLength(2);
  expect(issues.every((issue) => issue.includes('P10-7-TYPE-ASSERTION'))).toBe(
    true
  );
});

test('a function over the size limit is a violation ', () => {
  const issues = p10Violations({
    sources: [source('pkgs/a/src/a.ts', LONG)],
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
    exceptions: [EXCEPTION],
  });
  expect(ok).toEqual([]);
  const more = p10Violations({
    sources: [source('pkgs/a/src/a.ts', `${WITH_EVAL}\n${WITH_EVAL}`)],
    exceptions: [EXCEPTION],
  });
  expect(more[0]).toContain(
    'exception covers 1 occurrences but the file has 2'
  );
  const fewer = p10Violations({
    sources: [source('pkgs/a/src/a.ts', 'export const a = 1;')],
    exceptions: [EXCEPTION],
  });
  expect(fewer[0]).toContain('has 0');
});

test('an exception for one rule does not cover another rule in the same file', () => {
  const issues = p10Violations({
    sources: [source('pkgs/a/src/a.ts', `${WITH_EVAL}\nlet x = 1;`)],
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

test('measuring reports counts per rule and file', () => {
  expect(
    measureP10([
      source('pkgs/a/src/a.ts', `${WITH_ASSERTION}\n${WITH_ASSERTION}`),
    ])
  ).toEqual({ 'P10-7-TYPE-ASSERTION': { 'pkgs/a/src/a.ts': 2 } });
});
