import { expect, test } from '@playwright/test';
import {
  captureBattleEvidence,
  captureBattleLayout,
  openBattleStory,
  settleMotion,
} from '../evidence';

test.use({ viewport: { width: 390, height: 844 }, video: 'on', trace: 'on' });

// regression: battleship-target-instructions-crowd-cells
test('storybook integration: battleship targeting instructions label their surface', async ({
  page,
}, info) => {
  await openBattleStory(page, 'screens-games-battleship-board--opening');
  try {
    // The region instruction heads the map; the cell instruction is the
    // Fire control directly under the cells it asks for.
    const heading = page.getByText('Choose a region', { exact: true });
    const map = page.getByTestId('game-session-board-target-grid');
    const aim = page.getByTestId('game-session-board-aim-grid');
    const fire = page.getByTestId('game-session-board-fire');
    await expect(fire).toHaveText('Choose a cell in A1–E2');
    const headingBounds = await heading.boundingBox();
    const mapBounds = await map.boundingBox();
    const aimBounds = await aim.boundingBox();
    const fireBounds = await fire.boundingBox();
    if (!headingBounds || !mapBounds || !aimBounds || !fireBounds)
      throw new Error('Target workbench is not visible');
    expect(headingBounds.y + headingBounds.height).toBeLessThanOrEqual(
      mapBounds.y
    );
    expect(aimBounds.y + aimBounds.height).toBeLessThanOrEqual(fireBounds.y);
    expect(fireBounds.y - (aimBounds.y + aimBounds.height)).toBeLessThan(16);
    expect(aimBounds.x).toBeGreaterThanOrEqual(0);
    expect(aimBounds.x + aimBounds.width).toBeLessThanOrEqual(390);
  } finally {
    await captureBattleEvidence(page, info);
  }
});

// regression: battleship-phone-shot-history-overflow
test('storybook integration: battleship shot history keeps the own seat on a phone', async ({
  page,
}, info) => {
  // Earlier shots add the move record above the board. The story's play
  // checks Fire and the own seat fit before input (a failure fails the open);
  // after the shot the key and own seat must still fit without scrolling.
  await openBattleStory(
    page,
    'screens-games-battleship-board--fire-a-shot',
    info
  );
  try {
    await expect(page.getByTestId('game-session-record')).toBeVisible();
    for (const id of [
      'game-session-board-target-key',
      'game-session-seat-near',
    ]) {
      const bounds = await page.getByTestId(id).boundingBox();
      if (!bounds) throw new Error(`${id} is not visible`);
      expect(bounds.y).toBeGreaterThanOrEqual(0);
      expect(bounds.y + bounds.height).toBeLessThanOrEqual(844);
    }
    expect(
      await page.evaluate(() => document.scrollingElement?.scrollTop ?? 0)
    ).toBe(0);
  } finally {
    await captureBattleEvidence(page, info);
  }
});

// In enlarged placement the space kept for a longer refusal sat between the
// "Place in" heading and its guidance: a 40-60px dead band on a phone.
// regression: battleship-placement-heading-band
// regression: phone-floating-bars-crowd-stage
// The floating bars took 34px more of a phone's height than the bars before
// them, so the placement pad ended at 856px in an 844px window.
test('storybook integration: battleship placement heading sits with its guidance on a phone', async ({
  page,
}, info) => {
  await openBattleStory(
    page,
    'screens-games-battleship-setup--enlarged-placement',
    info
  );
  const heading = await page
    .getByTestId('game-session-setup-region-heading')
    .boundingBox();
  const guidance = await page
    .getByTestId('game-session-setup-guidance')
    .boundingBox();
  const grid = await page
    .getByTestId('game-session-setup-precision')
    .boundingBox();
  if (!heading || !guidance || !grid) throw new Error('Placement not shown');
  expect(guidance.y - (heading.y + heading.height)).toBeLessThanOrEqual(8);
  expect(grid.y - (guidance.y + guidance.height)).toBeLessThanOrEqual(8);
});

// After the rival sank a ship, the phone strip carried two-line caption and
// move list ("…sank the Destroyer at B9. Your turn to fire." and "B9 sinks
// the Destroyer"), pushing the own seat to 878px on a 390x844 screen.
// regression: battleship-sink-line-pushes-seat
test('storybook integration: battleship own seat stays on a phone after the rival sinks a ship', async ({
  page,
}, info) => {
  await openBattleStory(
    page,
    'screens-games-battleship-board--sunk-by-rival',
    info
  );
  for (const id of ['game-session-board-fire', 'game-session-seat-near']) {
    const box = await page.getByTestId(id).boundingBox();
    if (!box) throw new Error(`${id} is not shown`);
    expect(box.y + box.height).toBeLessThanOrEqual(844);
  }
});

// Finished, the result card sat above a board sized for play, pushing the
// fleet switch and the own seat below a 390x844 screen.
// regression: battleship-phone-switch-clipped
// regression: battleship-finished-board-pushes-seat
// regression: battleship-finished-board-ignores-place-line
test('storybook integration: battleship finished game keeps the switch and own seat on a phone', async ({
  page,
}, info) => {
  // A lost game opens on the viewer's own fleet, whose key is a row longer.
  for (const story of ['won', 'lost']) {
    await openBattleStory(
      page,
      `screens-games-battleship-board--${story}`,
      info
    );
    await page
      .getByRole('dialog', { name: 'Game over' })
      .getByTestId('game-result-close')
      .click();
    await settleMotion(page);
    const board = page.locator(
      '[data-shown="true"] [data-component="CellGridBoard"]'
    );
    const boardBox = await board.boundingBox();
    if (!boardBox) throw new Error('Missing finished fleet board');
    expect(boardBox.x).toBeGreaterThanOrEqual(12);
    expect(boardBox.x + boardBox.width).toBeLessThanOrEqual(378);
    const segments = page
      .getByTestId('game-session-board-view')
      .getByRole('radio');
    await expect(segments).toHaveCount(2);
    for (const button of await segments.all()) {
      expect(
        await button.evaluate((node) => {
          const box = node.getBoundingClientRect();
          return node.contains(
            document.elementFromPoint(box.x + box.width / 2, box.bottom - 1)
          );
        })
      ).toBe(true);
    }
    const layout = await captureBattleLayout(page, info);
    for (const id of ['game-session-board-view', 'game-session-seat-near']) {
      const box = await page.getByTestId(id).boundingBox();
      if (!box) throw new Error(`${story}: ${id} is not shown`);
      if (box.y + box.height > 844)
        throw new Error(
          `${story}: ${id} ends at ${box.y + box.height}px\n${JSON.stringify(layout)}`
        );
    }
  }
});
