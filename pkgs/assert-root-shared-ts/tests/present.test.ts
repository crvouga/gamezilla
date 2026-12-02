import { describe, expect, it } from 'bun:test';
import { AssertCrashError } from '@pkgs/assert-root-shared-ts/assert-crash-error';
import { present } from '@pkgs/assert-root-shared-ts/present';

describe('present', () => {
  it('returns the value unchanged, including falsy values', () => {
    expect(present(7, 'seven')).toBe(7);
    expect(present(0, 'zero')).toBe(0);
    expect(present('', 'empty text')).toBe('');
    expect(present(false, 'flag')).toBe(false);
  });

  it.each([null, undefined])(
    'throws naming what was missing for %p',
    (missing) => {
      expect(() => present(missing, 'the seat')).toThrow(AssertCrashError);
      expect(() => present(missing, 'the seat')).toThrow(
        'expected the seat to be present'
      );
    }
  );
});
