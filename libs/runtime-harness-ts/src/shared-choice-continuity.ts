import { actorUi, scenarioAction } from '@libs/harness-ts/actor-ui';
import type { ProductHarness } from '@libs/harness-ts/harness';
import {
  createSpace,
  openSpaceLink,
} from '@libs/spaces-harness-ts/space-actions';
import { readSpaceLink } from '@libs/spaces-harness-ts/spaces-ui-reads';
import { Handles } from '@libs/test-ids-shared-ts/handles';

export const prepareSharedChoice = scenarioAction({
  name: 'prepareSharedChoice',
  act: async (s, actor: string) => {
    await Promise.resolve(createSpace.act(s, 'bob'));
    const link = await readSpaceLink(s, 'bob');
    if (link === null) throw new Error('The host has no space link');
    await Promise.resolve(openSpaceLink.act(s, actor, link));
  },
});

export async function sharedChoiceLink(
  s: ProductHarness,
  actor: string
): Promise<string> {
  const link = await s.actors.get(actor)?.currentPath();
  if (link === undefined || !link.startsWith('/space/'))
    throw new Error('The shared choice is not open');
  return link;
}

export const attemptSharedChoice = scenarioAction({
  name: 'attemptSharedChoice',
  act: async (s, actor: string) => {
    const ui = await actorUi(s, actor);
    await ui.get(Handles.spaceJoin).tap({ timeoutMs: 15_000 });
    await s.session.waitForIdle();
  },
});

export async function sharedChoiceCanBePutAside(
  s: ProductHarness,
  actor: string
): Promise<boolean> {
  const ui = await actorUi(s, actor);
  return (
    (await ui.get(Handles.navBack).isVisible()) ||
    (await ui.get(Handles.spaceBackToSpaces).isVisible()) ||
    (await ui.get(Handles.spaceClose).isVisible())
  );
}

async function refusalToastShown(
  ui: Awaited<ReturnType<typeof actorUi>>
): Promise<boolean> {
  const toast = ui.get('toast');
  return (
    (await toast.isVisible()) &&
    (await toast.attribute('data-tone')) === 'error'
  );
}

export async function sharedChoiceAvailability(
  s: ProductHarness,
  actor: string
) {
  const ui = await actorUi(s, actor);
  const button = ui.get(Handles.spaceJoin);
  const visible = await button.isVisible();
  const disabled = visible ? await button.attribute('disabled') : null;
  return {
    offered: visible && disabled === null,
    joinVisible: visible,
    refused: await refusalToastShown(ui),
    disabled,
    checkingHost: await ui.get(Handles.spaceJoinCheckingHost).isVisible(),
    hostOffline: await ui.get(Handles.spaceHostOffline).isVisible(),
    offline: await ui.get(Handles.spacesNeedConnection).isVisible(),
    pending: await ui.get(Handles.spaceJoinNotConfirmed).isVisible(),
    inside: await ui.get(Handles.spaceActive).isVisible(),
  };
}
