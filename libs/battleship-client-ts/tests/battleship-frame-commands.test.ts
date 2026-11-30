import { expect, test } from 'bun:test';
import { battleshipFrame } from '@libs/battleship-client-ts/battleship-frame';

test('Battleship offers no draw by agreement among its commands', () => {
  expect(battleshipFrame.drawOffers).toBe(false);
});
