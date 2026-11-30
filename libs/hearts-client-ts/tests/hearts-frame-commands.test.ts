import { expect, test } from 'bun:test';
import { heartsFrame } from '@libs/hearts-client-ts/hearts-frame';

test('Hearts offers no draw by agreement among its commands', () => {
  expect(heartsFrame.drawOffers).toBe(false);
});
