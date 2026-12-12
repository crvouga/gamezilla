import { expect, test } from '../../../storybook/browser-test';
import { openBoard, touchSpectatorColumn } from './capture';
import { boardContext } from './matrix';

test.use(boardContext(390));

// regression: connect-four-evidence-waits-for-spectator-enable
test('storybook integration: connect-four spectator native touch remains inert', async ({
  page,
}) => {
  await openBoard(page, 'watching');
  const board = page.getByTestId('game-session-board');
  const before = await board.getAttribute('data-cells');
  await touchSpectatorColumn(page);
  await expect(board).toHaveAttribute('data-cells', before ?? '');
});

test('storybook integration: connect-four Moves keeps the latest rack read-only until Back', async ({
  page,
}) => {
  await openBoard(page, 'drop-a-disc');
  const rack = page.getByTestId('game-session-board');
  const before = await rack.getAttribute('data-cells');
  await page.getByTestId('game-session-review-move-1').click();
  const first = page.getByTestId('game-session-board-column-1');
  const last = page.getByTestId('game-session-board-column-7');
  await expect(last).toHaveAttribute('aria-disabled', 'true');
  await first.focus();
  await page.keyboard.press('End');
  await expect(last).toBeFocused();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Space');
  await last.dispatchEvent('click', { detail: 0 });
  await touchSpectatorColumn(page);
  await expect(rack).toHaveAttribute('data-cells', before ?? '');
  await page.getByTestId('game-session-back-to-live').click();
  await last.press('Enter');
  await expect(page.getByTestId('game-session-board-cell-6')).toHaveAttribute(
    'data-disc',
    '1'
  );
});

test('storybook integration: connect-four confirming a different column requires a second selection', async ({
  page,
}) => {
  await openBoard(page, 'confirm-before-dropping');
  const rack = page.getByTestId('game-session-board');
  const before = await rack.getAttribute('data-cells');
  await page.getByTestId('game-session-board-column-2').tap();
  const column = page.getByTestId('game-session-board-column-3');
  await column.tap();
  await expect(column).toHaveAccessibleName(/Drop in column 3 to confirm/);
  await expect(rack).toHaveAttribute('data-cells', before ?? '');
  await column.press('Enter');
  await expect(page.getByTestId('game-session-board-cell-2')).toHaveAttribute(
    'data-disc',
    '2'
  );
});
