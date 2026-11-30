import { actorUi } from '@libs/harness-ts/actor-ui';
import type { ProductHarness } from '@libs/harness-ts/harness';

/** Read only the finished-match figures, feed and empty state visible on the profile. */
export async function profileMatchActivity(s: ProductHarness, actor: string) {
  const ui = await actorUi(s, actor);
  const read = async (handle: string) => {
    const element = ui.get(handle);
    return (await element.isVisible()) ? await element.text() : null;
  };
  return {
    finished: await read('profile-matches-finished'),
    won: await read('profile-matches-won'),
    drawn: await read('profile-matches-drawn'),
    feed: await read('profile-match-activity-feed'),
    empty: await ui.get('profile-match-activity-empty').isVisible(),
  };
}
