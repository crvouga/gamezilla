import { expect, test } from 'bun:test';
import { fingerprint } from '@pkgs/harness-root-shared-ts/fingerprint';

// regression: fingerprint-rejects-null-field
test('a value with a null field has a fingerprint that ignores key order', () => {
  expect(fingerprint({ b: null, a: { d: [null], c: 1 } })).toBe(
    '{"a":{"c":1,"d":[null]},"b":null}'
  );
  expect(fingerprint({ a: { c: 1, d: [null] }, b: null })).toBe(
    fingerprint({ b: null, a: { d: [null], c: 1 } })
  );
});
