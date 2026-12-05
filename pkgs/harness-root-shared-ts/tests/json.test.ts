import { expect, test } from 'bun:test';
import { fingerprint } from '../src/fingerprint';

test('fingerprints nested null properties in canonical key order', () => {
  expect(fingerprint({ z: null, a: [{ b: null, a: false }] })).toBe(
    '{"a":[{"a":false,"b":null}],"z":null}'
  );
});
