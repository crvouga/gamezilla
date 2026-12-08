import { expect, test } from 'bun:test';
import { shotGridCells } from '@libs/battleship-client-ts/battleship-grid-cells';
import { BattleshipTargetGrid } from '@libs/battleship-client-ts/battleship-target-grid';
import userEvent from '@testing-library/user-event';
import { byTestId, renderBoard } from './render';

// regression: battleship-region-repeats-full-board-filter
test('aiming at J10 does not re-read the source board unnecessarily', async () => {
  const cells = shotGridCells({ shots: [], interactive: true, aiming: null });
  let sourceReads = 0;
  const readCells = () => {
    sourceReads += 1;
    return cells;
  };
  const aimed: string[] = [];
  renderBoard(() => (
    <BattleshipTargetGrid
      label="Targeting"
      testId="workload"
      cells={readCells()}
      onAim={(cell) => aimed.push(cell)}
    />
  ));
  sourceReads = 0;
  await userEvent.setup().click(byTestId('workload-target-j10'));
  expect(aimed).toEqual(['j10']);
  expect(byTestId('workload-target-j10').getAttribute('aria-label')).toBe(
    'Fire at J10'
  );
  expect(sourceReads).toBeLessThanOrEqual(2);
});
