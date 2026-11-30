import { actorUi, scenarioAction } from '@libs/harness-ts/actor-ui';
import type { ProductHarness } from '@libs/harness-ts/harness';
import { bringToFront } from '@libs/harness-ts/observations';

const RETURN_TO_GAME = 'return-to-game';
const RETURN_TO_GAME_GO = `${RETURN_TO_GAME}-go`;
const SEEK = 'multiplayer-find';
const FIND_OPPONENT_OFFER = 'game-choice-multiplayer-offer';

export type ReturnOffered = 'custom' | 'matched' | null;

export async function returnToGameOffered(
  s: ProductHarness,
  actor: string
): Promise<ReturnOffered> {
  await bringToFront(s, actor);
  const offer = (await actorUi(s, actor)).get(RETURN_TO_GAME);
  if (!(await offer.isVisible())) return null;
  const kind = await offer.attribute('data-kind');
  return kind === 'custom' || kind === 'matched' ? kind : null;
}

export async function seekOpponentOffered(
  s: ProductHarness,
  actor: string
): Promise<boolean> {
  await bringToFront(s, actor);
  const ui = await actorUi(s, actor);
  if (await ui.get(SEEK).isVisible()) return true;
  const offer = ui.get(FIND_OPPONENT_OFFER);
  return (
    (await offer.isVisible()) &&
    (await offer.attribute('data-offer')) === 'seek'
  );
}

export const returnToGame = scenarioAction({
  name: 'returnToGame',
  act: async (s, actor: string) => {
    await bringToFront(s, actor);
    await (await actorUi(s, actor)).get(RETURN_TO_GAME_GO).tap();
    await s.session.waitForIdle();
  },
});

export const returnToGameIfOffered = scenarioAction({
  name: 'returnToGameIfOffered',
  act: async (s, actor: string) => {
    if ((await returnToGameOffered(s, actor)) === null) return;
    await Promise.resolve(returnToGame.act(s, actor));
  },
});
