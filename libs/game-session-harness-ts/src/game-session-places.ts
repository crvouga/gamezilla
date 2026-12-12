import { actorUi } from '@libs/harness-ts/actor-ui';
import type { ProductHarness } from '@libs/harness-ts/harness';

const SHEET_CLOSERS = [
  'game-session-resume',
  'game-session-back-to-live',
  'game-session-setup-done',
];

export async function gameSessionScreen(
  s: ProductHarness,
  actor: string
): Promise<'setup' | 'play' | null> {
  const content = (await actorUi(s, actor)).get('game-session-content');
  if (!(await content.isVisible())) return null;
  const phase = await content.attribute('data-phase');
  return phase === 'none' || phase === 'configuring' ? 'setup' : 'play';
}

export async function closeGameSessionSheets(
  s: ProductHarness,
  actor: string
): Promise<void> {
  const ui = await actorUi(s, actor);
  for (const closer of SHEET_CLOSERS)
    if (await ui.get(closer).isVisible()) {
      await ui.get(closer).tap();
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
  if (!(await ui.get(row).isVisible())) return false;
  await ui.get(row).tap();
  await s.session.waitForIdle();
  return ui.get(control).isVisible();
}
