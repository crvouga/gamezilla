import {
  actorUi,
  ensureActor,
  scenarioAction,
} from '@libs/harness-ts/actor-ui';
import type { ProductHarness } from '@libs/harness-ts/harness';
import { Handles } from '@libs/test-ids-shared-ts/handles';

const PRESS_WAIT_MS = 2_000;

export const openProfileAddress = scenarioAction({
  name: 'openProfileAddress',
  act: async (s, actorId: string, path: string) => {
    await ensureActor(s, actorId, path);
    const actor = s.actors.get(actorId);
    if (actor === undefined) throw new Error(`${actorId} has no app open`);
    if ((await actor.currentPath()) !== path) await actor.openLink(path);
    await s.session.waitForIdle();
  },
});

export const pressProfileControl = scenarioAction({
  name: 'pressProfileControl',
  act: async (s, actorId: string, control: string) => {
    const ui = await actorUi(s, actorId);
    await ui.get(control).tap({ timeoutMs: PRESS_WAIT_MS });
    await s.session.waitForIdle();
  },
});

export async function profileAddress(
  s: ProductHarness,
  actorId: string
): Promise<string | null> {
  await actorUi(s, actorId);
  return (await s.actors.get(actorId)?.currentPath()) ?? null;
}

export async function profileEditShown(
  s: ProductHarness,
  actorId: string
): Promise<boolean> {
  const ui = await actorUi(s, actorId);
  return ui.get(Handles.profileEditAvatar).isVisible();
}
