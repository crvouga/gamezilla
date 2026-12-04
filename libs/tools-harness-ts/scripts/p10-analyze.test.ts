import { expect, test } from 'bun:test';
import { analyzeP10 } from './p10-analyze';
import type { Fixtures } from './p10-fixture-shape';
import { CONTROL_FLOW_FIXTURES } from './p10-fixtures-control-flow';
import { STATE_AND_TYPE_FIXTURES } from './p10-fixtures-state-and-types';
import { P10_RULE_IDS, type P10RuleId } from './p10-rules';

const FIXTURES: Record<P10RuleId, Fixtures> = {
  ...CONTROL_FLOW_FIXTURES,
  ...STATE_AND_TYPE_FIXTURES,
};

function found(
  rule: P10RuleId,
  source: string,
  path: string | undefined = 'sample.tsx'
): number {
  return analyzeP10(path, source).filter((finding) => finding.rule === rule)
    .length;
}

test('every rule has fixtures that must fail and fixtures that must pass', () => {
  expect(Object.keys(FIXTURES).sort()).toEqual([...P10_RULE_IDS].sort());
  for (const rule of P10_RULE_IDS) {
    expect(FIXTURES[rule].violations.length).toBeGreaterThanOrEqual(2);
    expect(FIXTURES[rule].allowed.length).toBeGreaterThanOrEqual(1);
  }
});

for (const rule of P10_RULE_IDS) {
  for (const fixture of FIXTURES[rule].violations) {
    test(`${rule} rejects ${fixture.name}`, () => {
      expect(found(rule, fixture.source, fixture.path)).toBe(
        fixture.count ?? 1
      );
    });
  }
  for (const fixture of FIXTURES[rule].allowed) {
    test(`${rule} accepts ${fixture.name}`, () => {
      expect(found(rule, fixture.source, fixture.path)).toBe(0);
    });
  }
}

test('declaration files are analyzed like any other source', () => {
  expect(found('P10-7-ANY', 'export type A = any;', 'types.d.ts')).toBe(1);
});

test('findings carry the line they start on, in source order', () => {
  const source = 'const a = 1;\n\nlabel: for (;;) { break label; }';
  const lines = analyzeP10('x.ts', source).map((finding) => finding.line);
  expect(lines).toEqual([...lines].sort((a, b) => a - b));
  expect(lines[0]).toBe(3);
});

test('a source that cannot be parsed into a function still analyzes', () => {
  expect(() => analyzeP10('broken.ts', 'function (')).not.toThrow();
});

test('analysis is deterministic', () => {
  const source = FIXTURES['P10-1-RECURSION'].violations
    .map((fixture) => fixture.source)
    .join('\n');
  expect(analyzeP10('x.tsx', source)).toEqual(analyzeP10('x.tsx', source));
});
