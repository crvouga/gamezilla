import { expect, test } from '../../../../../storybook/browser-test';
import { openBattleStory } from '../../evidence';
import { defineInputChecks } from '../checks';
import { defineLockedInspectionChecks } from '../locked-checks';

const viewport = { width: 768, height: 1024 };
test.use({
  viewport,
  hasTouch: true,
  video: { mode: 'retain-on-failure', size: viewport },
  trace: 'retain-on-failure',
});

test.describe('tablet', () => {
  defineInputChecks();
  defineLockedInspectionChecks();

  test('storybook integration: battleship tablet target board stays put when turns switch', async ({
    page,
  }, info) => {
    await openBattleStory(
      page,
      'screens-games-battleship-board--your-turn',
      info
    );
    const yourTurn = await page
      .getByTestId('game-session-board-target-grid')
      .boundingBox();
    await openBattleStory(
      page,
      'screens-games-battleship-board--waiting-for-opponent',
      info
    );
    await page.getByTestId('game-session-board-view-target').click();
    const waiting = await page
      .getByTestId('game-session-board-target-grid')
      .boundingBox();
    if (!yourTurn || !waiting) throw new Error('Missing target grid');
    expect(Math.abs(yourTurn.y - waiting.y)).toBeLessThanOrEqual(1);
    expect(Math.abs(yourTurn.height - waiting.height)).toBeLessThanOrEqual(1);
    expect(Math.abs(yourTurn.width - waiting.width)).toBeLessThanOrEqual(1);
  });
});
