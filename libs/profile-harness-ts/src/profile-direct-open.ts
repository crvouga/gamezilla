/**
 * Profile screens reached by their address alone, the way a pasted link or a
 * reload reaches them: nothing in the app led there, so the way out cannot
 * be "wherever the person came from".
 */

import {
  actorUi,
  ensureActor,
  scenarioAction,
} from '@libs/harness-ts/actor-ui';
import type { ProductHarness } from '@libs/harness-ts/harness';
import { Handles } from '@libs/test-ids-shared-ts/handles';

const PRESS_WAIT_MS = 2_000;

/**
 * Open the app on `path` (a first open starts there; an open app is sent
 * there from outside, as the address bar does).
 */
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

/** Press the control with test id `control` on the screen the actor is on. */
export const pressProfileControl = scenarioAction({
  name: 'pressProfileControl',
  act: async (s, actorId: string, control: string) => {
    const ui = await actorUi(s, actorId);
    await ui.get(control).tap({ timeoutMs: PRESS_WAIT_MS });
    await s.session.waitForIdle();
  },
});

/** The address the actor's app is on. */
export async function profileAddress(
  s: ProductHarness,
  actorId: string
): Promise<string | null> {
  await actorUi(s, actorId);
  return (await s.actors.get(actorId)?.currentPath()) ?? null;
}

/** Edit profile is the screen in front. */
export async function profileEditShown(
  s: ProductHarness,
  actorId: string
): Promise<boolean> {
  const ui = await actorUi(s, actorId);
  return ui.get(Handles.profileEditAvatar).isVisible();
}
