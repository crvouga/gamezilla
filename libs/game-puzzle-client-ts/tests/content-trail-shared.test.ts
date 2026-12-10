import { expect, test } from 'bun:test';
import { pickContentTrail } from '@libs/game-puzzle-client-ts/use-content-trail-state';

const PACK = '{"section":"play","trail":[]}';
const OTHER = '{"section":"build","trail":[]}';

test("the space's trail for this person wins over this device's address", () => {
  expect(pickContentTrail(PACK, OTHER)).toBe(PACK);
  expect(pickContentTrail(PACK, undefined)).toBe(PACK);
});

test('going back to the library on another device closes the pack here', () => {
  expect(pickContentTrail(null, PACK)).toBeUndefined();
});

test('with nothing kept in the space the address still keeps the place', () => {
  expect(pickContentTrail(undefined, PACK)).toBe(PACK);
  expect(pickContentTrail(undefined, undefined)).toBeUndefined();
});
