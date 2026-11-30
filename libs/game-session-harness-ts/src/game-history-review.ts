import { actorUi, scenarioAction } from '@libs/harness-ts/actor-ui';
import type { ProductHarness } from '@libs/harness-ts/harness';
import { bringToFront } from '@libs/harness-ts/observations';

const SHOWN = 'game-history-review-move';

export const openGameHistoryRecord = scenarioAction({
  name: 'openGameHistoryRecord',
  act: async (s, actor: string) => {
    const ui = await actorUi(s, actor);
    await bringToFront(s, actor);
    if (await ui.get(SHOWN).isVisible()) return;
    await ui.get('game-history-record').tap();
    await s.session.waitForIdle();
  },
});

export async function gameHistoryReviewPosition(
  s: ProductHarness,
  actor: string
): Promise<string | null> {
  const ui = await actorUi(s, actor);
  await bringToFront(s, actor);
  const shown = ui.get(SHOWN);
  return (await shown.isVisible())
    ? await shown.attribute('data-shown-position')
    : null;
}
