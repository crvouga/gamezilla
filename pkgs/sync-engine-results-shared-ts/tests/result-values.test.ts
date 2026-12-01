import { describe, expect, test } from 'bun:test';
import {
  wireCount,
  wireInstant,
  wireScore,
} from '@pkgs/sync-engine-results-shared-ts/result-values';

describe('wireCount', () => {
  test('normalizes numbers, bigint and numeric strings', () => {
    expect(wireCount(0)).toBe(0);
    expect(wireCount(7)).toBe(7);
    expect(wireCount(12n)).toBe(12);
    expect(wireCount('41')).toBe(41);
  });

  test('rejects negatives, fractions, NaN, unsafe and non-numbers', () => {
    for (const bad of [
      -1,
      1.5,
      Number.NaN,
      Number.MAX_SAFE_INTEGER + 1,
      'abc',
      null,
      undefined,
      {},
      2n ** 70n,
    ])
      expect(() => wireCount(bad)).toThrow();
  });
});

describe('wireScore', () => {
  test('accepts finite numbers and numeric strings including negatives', () => {
    expect(wireScore(-2.5)).toBe(-2.5);
    expect(wireScore('3.25')).toBe(3.25);
  });

  test('rejects non-finite and non-numeric input', () => {
    for (const bad of [Number.NaN, Infinity, 'x', null, 1n])
      expect(() => wireScore(bad)).toThrow();
  });
});

describe('wireInstant', () => {
  test('normalizes Date, ISO strings and epoch milliseconds to one ISO form', () => {
    const iso = '2026-09-28T04:04:33.306Z';
    const ms = Date.parse(iso);
    expect(wireInstant(new Date(iso))).toBe(iso);
    expect(wireInstant(iso)).toBe(iso);
    expect(wireInstant(ms)).toBe(iso);
    expect(wireInstant('2026-09-28T06:04:33.306+02:00')).toBe(iso);
  });

  test('rejects invalid dates and other types', () => {
    for (const bad of [
      'not a date',
      new Date(Number.NaN),
      null,
      {},
      Number.NaN,
    ])
      expect(() => wireInstant(bad)).toThrow();
  });
});
