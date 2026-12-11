import type { Page } from '@playwright/test';
import { expect, test } from '../../../../storybook/browser-test';
import {
  captureBattleEvidence,
  openBattleStory,
  outlastLockOn,
} from '../evidence';

async function aimSurface(page: Page) {
  const workbench =
    (await page.getByTestId('game-session-board-region').count()) > 0;
  if (workbench) await page.getByTestId('game-session-board-area-9').tap();
  return (cell: string) =>
    page.getByTestId(
      workbench
        ? `game-session-board-aim-${cell}`
        : `game-session-board-target-${cell}`
    );
}

export function defineInputChecks() {
  defineAimConfirmationCheck();
  definePassiveInspectionCheck();
}

function defineAimConfirmationCheck() {
  test(`storybook integration: battleship pending confirmation dark`, async ({
    page,
  }, info) => {
    const errors = await openBattleStory(
      page,
      'screens-games-battleship-board--opening'
    );
    let aim = (cell: string) => page.getByTestId(cell);
    const lockOn = page.getByTestId('game-session-board-lock-on');
    await test.step('Lock on with touch and move the lock from J9 to J10', async () => {
      aim = await aimSurface(page);
      await aim('j9').tap();
      await aim('j10').tap();
      await expect(lockOn).toHaveText(
        'Locking on J10. Tap it again to cancel.'
      );
      await expect(
        page.getByTestId('game-session-board-confirmation').getByRole('button')
      ).toHaveCount(0);
    });
    await test.step('Tap J10 again to cancel, then lock on with the keyboard', async () => {
      await aim('j10').tap();
      await expect(lockOn).toHaveCount(0);
      await expect(page.getByTestId('game-session-board-hint')).toHaveText(
        'Tap a cell to fire'
      );
      await aim('j9').focus();
      await page.keyboard.press('ArrowDown');
      await expect(aim('j10')).toBeFocused();
      await info.attach('keyboard-focus', {
        body: await page.screenshot({ animations: 'disabled' }),
        contentType: 'image/png',
      });
      await page.keyboard.press('Enter');
      await expect(lockOn).toContainText('Locking on J10');
    });
    await test.step('The lock runs out, fires once and keeps the pending coordinate', async () => {
      await outlastLockOn(page);
      await expect(aim('j10')).toHaveAccessibleName(
        'J10: fired, waiting for the result'
      );
      await expect(page.getByTestId('game-session-board-firing')).toContainText(
        'Firing at J10'
      );
      await expect(page.getByText('Shots so far')).toHaveCount(0);
      await expect(page.getByTestId('game-session-status')).toContainText(
        'Sending choice…'
      );
      await captureBattleEvidence(page, info);
    });
    expect(errors).toEqual([]);
  });
}

function definePassiveInspectionCheck() {
  test(`storybook integration: battleship passive inspection dark`, async ({
    page,
  }, info) => {
    const errors = await openBattleStory(
      page,
      'screens-games-battleship-board--watching'
    );
    const switcher = page.getByTestId('game-session-board-view-target');
    if (await switcher.isVisible()) await switcher.click();
    await expect(page.getByTestId('game-session-board-region')).toHaveCount(0);
    await expect(
      page.getByText('Shots so far').filter({ visible: true }).first()
    ).toBeVisible();
    await expect(
      page.getByTestId('game-session-board-target-f10')
    ).toHaveAccessibleName('F10: hit, sunk Destroyer');
    await expect(
      page.getByTestId('game-session-board-confirmation')
    ).toHaveCount(0);
    await captureBattleEvidence(page, info);
    expect(errors).toEqual([]);
  });
}
