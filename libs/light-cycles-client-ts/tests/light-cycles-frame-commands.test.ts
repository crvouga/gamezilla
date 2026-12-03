import { expect, test } from 'bun:test';
import { lightCyclesFrame } from '@libs/light-cycles-client-ts/light-cycles-frame';

test('Light Cycles offers no draw by agreement at any table size', () => {
  for (const riders of [2, 3, 4] as const)
    expect(lightCyclesFrame(riders).drawOffers).toBe(false);
});

// regression: light-cycles-marker-unmatched
test("each rider's seat is painted with its own trail's paint", () => {
  const frame = lightCyclesFrame(4);
  expect(
    (['white', 'black', 'red', 'blue'] as const).map(
      (side) => frame.seats.look(side).color
    )
  ).toEqual(['trail-one', 'trail-two', 'trail-three', 'trail-four']);
});
