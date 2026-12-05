import { describe, expect, test } from 'bun:test';
import { assertProperty } from '@pkgs/property-shared-ts/assert-property';
import { arbJsonValue } from '@pkgs/property-shared-ts/json';
import fc from 'fast-check';

function failingProperty() {
  return fc.property(fc.nat(), (n) => n < 5);
}

describe('assertProperty', () => {
  test('the pinned seed makes a run reproducible, PBT_RANDOM does not', () => {
    const seen: number[][] = [[], []];
    for (const run of seen) {
      assertProperty(
        'record',
        fc.property(fc.nat(), (n) => {
          run.push(n);
        })
      );
    }
    const pinned = process.env['PBT_RANDOM'] !== '1';
    expect(Bun.deepEquals(seen[0], seen[1])).toBe(pinned);
  });

  test('a failing property throws with its counterexample', () => {
    expect(() => assertProperty('fails', failingProperty())).toThrow(
      /Counterexample/
    );
  });

  test('property: JSON arbitraries survive a JSON round-trip', () => {
    assertProperty(
      'json round-trip',
      fc.property(arbJsonValue(), (value) => {
        expect(JSON.parse(JSON.stringify(value))).toEqual(value);
      })
    );
  });
});
