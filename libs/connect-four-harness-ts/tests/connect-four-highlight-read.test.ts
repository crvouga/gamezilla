import { expect, test } from 'bun:test';
import { countWinningCells } from '@libs/connect-four-harness-ts/connect-four-actions';

// regression: connect-four-highlight-counts-stylesheet
// regression: connect-four-highlight-overlaps-browser-reads
// regression: connect-four-highlight-full-seat-projection
test('the winning alignment read counts highlighted cells without counting CSS', async () => {
  const winning = new Set([0, 7, 14, 21]);
  let reading = false;
  const readWinning = async (cell: number) => {
    if (reading)
      throw new Error('Invalid state: an evaluate() is already pending');
    reading = true;
    await Promise.resolve();
    reading = false;
    return String(winning.has(cell));
  };
  expect(await countWinningCells(readWinning)).toBe(4);
});
