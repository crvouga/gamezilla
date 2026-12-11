import { describe, expect, test } from 'bun:test';
import {
  isLayoutShiftViolation,
  isLayoutStabilityError,
  isLayoutStabilityReading,
  type LayoutShiftViolation,
  LayoutStabilityError,
  layoutStabilityProblems,
} from '@pkgs/layout-stability-shared-ts/layout-stability';

const rect = { x: 0, y: 0, width: 10, height: 20 };

const shift: LayoutShiftViolation = {
  value: 0.25,
  atMs: 1234.4,
  url: 'http://app.test/',
  state: 'loaded',
  trigger: null,
  sources: [{ element: 'main', previous: rect, current: { ...rect, y: 40 } }],
};

describe('layout stability readings', () => {
  test('a violation needs a positive value and well-formed sources', () => {
    expect(isLayoutShiftViolation(shift)).toBe(true);
    expect(isLayoutShiftViolation({ ...shift, value: 0 })).toBe(false);
    expect(isLayoutShiftViolation({ ...shift, sources: [{}] })).toBe(false);
    expect(isLayoutShiftViolation(null)).toBe(false);
  });

  test('a reading is either unmeasured with a reason or measured with counts', () => {
    expect(
      isLayoutStabilityReading({
        status: 'unmeasured',
        documentId: 'a',
        reason: 'no observer',
      })
    ).toBe(true);
    expect(
      isLayoutStabilityReading({
        status: 'measured',
        documentId: 'a',
        cumulative: 0.25,
        shifts: 1,
        violations: [shift],
      })
    ).toBe(true);
    expect(
      isLayoutStabilityReading({
        status: 'measured',
        documentId: 'a',
        cumulative: -1,
        shifts: 1,
        violations: [],
      })
    ).toBe(false);
    expect(isLayoutStabilityReading({ status: 'unmeasured' })).toBe(false);
  });
});

describe('layout stability problems', () => {
  test('an unmeasured document is a problem', () => {
    expect(
      layoutStabilityProblems([
        { status: 'unmeasured', documentId: 'a', reason: 'no observer' },
      ])
    ).toEqual(['  not measured: no observer']);
  });

  test('a shift is described and dropped shifts are counted', () => {
    const [described, dropped] = layoutStabilityProblems([
      {
        status: 'measured',
        documentId: 'a',
        cumulative: 0.75,
        shifts: 4,
        violations: [shift],
      },
    ]);
    expect(described).toContain('layout shift 0.25 at 1234 ms');
    expect(described).toContain('main: 0,0 10x20 -> 0,40 10x20');
    expect(dropped).toBe('  and 3 more layout shifts');
  });

  test('a stable document has no problems', () => {
    expect(
      layoutStabilityProblems([
        {
          status: 'measured',
          documentId: 'a',
          cumulative: 0,
          shifts: 0,
          violations: [],
        },
      ])
    ).toEqual([]);
  });
});

describe('layout stability errors', () => {
  test('the error is recognised by name and lists every problem', () => {
    const error = new LayoutStabilityError(['  one', '  two']);
    expect(isLayoutStabilityError(error)).toBe(true);
    expect(error.message).toContain('  one\n  two');
    expect(isLayoutStabilityError(new Error('other'))).toBe(false);
    expect(isLayoutStabilityError('layout')).toBe(false);
  });
});
