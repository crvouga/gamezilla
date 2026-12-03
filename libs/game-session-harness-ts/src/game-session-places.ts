import { actorUi } from '@libs/harness-ts/actor-ui';
import type { ProductHarness } from '@libs/harness-ts/harness';
import { Handles } from '@libs/test-ids-shared-ts/handles';

const HOME_PLACES: ReadonlySet<string> = new Set([
  'home',
  'setup',
  'stage',
  'result',
]);

const DEEPEST_PLACE = 3;

export async function gameSessionPlace(
  s: ProductHarness,
  actor: string
): Promise<string | null> {
  const content = (await actorUi(s, actor)).get('game-session-content');
  return (await content.isVisible())
    ? await content.attribute('data-place')
    : null;
}

export async function showGameSessionHome(
  s: ProductHarness,
  actor: string
): Promise<void> {
  const ui = await actorUi(s, actor);
  for (let step = 0; step < DEEPEST_PLACE; step += 1) {
    const place = await gameSessionPlace(s, actor);
    if (place === null || HOME_PLACES.has(place)) return;
    const back = place === 'commands' ? 'game-session-resume' : Handles.navBack;
    await ui.get(back).tap();
    await s.session.waitForIdle();
  }
}

export async function openGameSessionPlace(
  s: ProductHarness,
  actor: string,
  row: string,
  control: string
): Promise<boolean> {
  const ui = await actorUi(s, actor);
  if (await ui.get(control).isVisible()) return true;
  await showGameSessionHome(s, actor);
  if (await ui.get(control).isVisible()) return true;
  if (!(await ui.get(row).isVisible())) return false;
  await ui.get(row).tap();
  await s.session.waitForIdle();
  return ui.get(control).isVisible();
}
