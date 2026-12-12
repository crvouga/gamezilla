import { expect, test } from '../../../../storybook/browser-test';
import { captureBattleEvidence, openBattleStory } from '../evidence';

function cellLabels(cells: Element[]): (string | null)[] {
  return cells.map((cell) => cell.getAttribute('aria-label'));
}

export function defineLockedInspectionChecks() {
  test(`storybook integration: battleship locked fleet inspection dark`, async ({
    page,
  }, info) => {
    await openBattleStory(page, 'screens-games-battleship-setup--locked');
    const grid = page.getByTestId('game-session-setup-grid');
    const names = await grid.locator('[data-cell]').evaluateAll(cellLabels);
    try {
      const cell = page.getByTestId('game-session-setup-cell-g4');
      await expect(cell).toHaveAccessibleName('G4: Destroyer');
      await cell.focus();
      await page.keyboard.press('r');
      await page.keyboard.press('Enter');
      await expect(cell).toHaveAccessibleName('G4: Destroyer');
      expect(await grid.locator('[data-cell]').evaluateAll(cellLabels)).toEqual(
        names
      );
    } finally {
      await captureBattleEvidence(page, info);
    }
  });
}
