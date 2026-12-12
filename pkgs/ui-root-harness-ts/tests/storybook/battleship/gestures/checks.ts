import type { Page, TestInfo } from '@playwright/test';
import { expect } from '../../../../storybook/browser-test';
import { openBattleStory } from '../evidence';
import { center, dragShip, touch } from './input';

export async function verifyDrag(page: Page, info: TestInfo, width: number) {
  await openBattleStory(page, 'screens-games-battleship-setup--partial');
  const grid = page.getByTestId('game-session-setup-grid');
  await grid.scrollIntoViewIfNeeded();
  await dragShip(page, grid, width === 390, info);
  const input = await touch(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const from = await center(grid.locator('[data-cell="c2"]'));
  const to = await center(grid.locator('[data-cell="c4"]'));
  await input.send('touchStart', [from]);
  await input.send('touchMove', [to]);
  await expect(grid.locator('[data-cell="c4"] span').first()).toHaveCSS(
    'animation-name',
    'none'
  );
  await input.send('touchStart', [to, { x: to.x + 30, y: to.y }]);
  await input.send('touchCancel', []);
  await input.close();
  await expect(grid.locator('[data-cell="c2"]')).toHaveAccessibleName(
    'C2: Carrier'
  );
  await expect(grid.locator('[data-cell="c4"]')).toHaveAccessibleName(
    'C4: open water'
  );
}
