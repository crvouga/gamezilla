import { describe, expect, test } from 'bun:test';
import {
  isLayoutShiftViolation,
  isLayoutStabilityError,
  isLayoutStabilityReading,
  LayoutStabilityError,
  layoutStabilityProblems,
} from '@pkgs/layout-stability-shared-ts/layout-stability';
import {
  addToLayoutShiftSession,
  createLayoutShiftSession,
  layoutStabilityScript,
} from '@pkgs/layout-stability-shared-ts/layout-stability-monitor';

const violation = {
  value: 0.000001,
  atMs: 12.4,
  url: 'http://localhost/home',
  state: 'screen home, complete, visible, online, 390x844',
  trigger: null,
  sources: [
    {
      element: 'main > div',
      previous: { x: 0, y: 0, width: 10, height: 10 },
      current: { x: 0, y: 20, width: 10, height: 10 },
    },
  ],
};

const measured = {
  status: 'measured' as const,
  documentId: 'a',
  cumulative: 0,
  shifts: 0,
  violations: [],
};

describe('a layout shift session', () => {
  function worstOf(shifts: readonly (readonly [number, number])[]): number {
    const session = createLayoutShiftSession();
    for (const [value, atMs] of shifts)
      addToLayoutShiftSession(session, value, atMs);
    return session.worst;
  }

  test('adds the shifts less than a second apart', () => {
    expect(
      worstOf([
        [0.25, 100],
        [0.5, 1_099],
      ])
    ).toBe(0.75);
  });

  test('ends once a second passes without a shift', () => {
    expect(
      worstOf([
        [0.25, 100],
        [0.5, 1_100],
      ])
    ).toBe(0.5);
  });

  test('ends five seconds after it began', () => {
    const shifts = Array.from(
      { length: 11 },
      (_, index) => [0.125, index * 500] as const
    );
    expect(worstOf(shifts)).toBe(1.25);
  });

  test('reports the worst session, not the last', () => {
    expect(
      worstOf([
        [0.5, 0],
        [0.125, 9_000],
      ])
    ).toBe(0.5);
  });
});

describe('a layout stability reading', () => {
  test('that measured no shift has no problem', () => {
    expect(layoutStabilityProblems([measured])).toEqual([]);
  });

  test('that shifted by any amount at all is a problem', () => {
    const problems = layoutStabilityProblems([
      { ...measured, cumulative: 0.000001, shifts: 1, violations: [violation] },
    ]);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('layout shift 0.000001');
    expect(problems[0]).toContain('main > div: 0,0 10x10 -> 0,20 10x10');
  });

  test('that could not measure is a problem, never a zero', () => {
    expect(
      layoutStabilityProblems([
        { status: 'unmeasured', documentId: 'a', reason: 'no observer' },
      ])
    ).toEqual(['  not measured: no observer']);
  });

  test('counts the shifts it had no room to keep', () => {
    expect(
      layoutStabilityProblems([
        { ...measured, cumulative: 1, shifts: 3, violations: [violation] },
      ])
    ).toHaveLength(2);
  });

  test('is refused when any part of it is missing', () => {
    expect(isLayoutStabilityReading(measured)).toBe(true);
    for (const broken of [
      null,
      [],
      {},
      { ...measured, documentId: undefined },
      { ...measured, status: 'fine' },
      { ...measured, cumulative: Number.NaN },
      { ...measured, cumulative: -1 },
      { ...measured, shifts: undefined },
      { ...measured, violations: [{}] },
      { status: 'unmeasured', documentId: 'a' },
    ])
      expect(isLayoutStabilityReading(broken)).toBe(false);
  });

  test('keeps only violations that really moved something', () => {
    expect(isLayoutShiftViolation(violation)).toBe(true);
    expect(isLayoutShiftViolation({ ...violation, value: 0 })).toBe(false);
  });
});

test('a layout failure is recognised after crossing a process boundary', () => {
  expect(isLayoutStabilityError(new LayoutStabilityError(['x']))).toBe(true);
  expect(isLayoutStabilityError(new Error('x'))).toBe(false);
});

test('the injected script stands on its own', () => {
  const transpiler = new Bun.Transpiler({ loader: 'js' });
  expect(() => transpiler.transformSync(layoutStabilityScript())).not.toThrow();
  expect(transpiler.scan(layoutStabilityScript()).imports).toEqual([]);
});
