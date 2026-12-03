import { actorUi, scenarioAction } from '@libs/harness-ts/actor-ui';
import type { ProductHarness } from '@libs/harness-ts/harness';
import { caps, visible } from '@libs/harness-ts/observations';
import { chooseOfflineCommand } from '@libs/harness-ts/offline-gestures';
import { HARNESS_PRIMARY_SERVER_ID } from '@libs/harness-ts/server-nodes';
import { Handles } from '@libs/test-ids-shared-ts/handles';

const WAIT_MS = 15_000;

export const openAddress = scenarioAction({
  name: 'openAddress',
  act: async (s, actorId: string, path: string) => {
    await actorUi(s, actorId);
    const actor = s.actors.get(actorId);
    if (actor === undefined) throw new Error(`${actorId} has no app open`);
    await actor.openLink(path);
    await s.session.waitForIdle();
  },
});

export const followNotFoundWayBack = scenarioAction({
  name: 'followNotFoundWayBack',
  act: async (s, actorId: string) => {
    const ui = await actorUi(s, actorId);
    await ui.get(Handles.routeNotFoundAction).tap({ timeoutMs: WAIT_MS });
    await s.session.waitForIdle();
  },
});

export async function notFoundShown(
  s: ProductHarness,
  actorId: string
): Promise<boolean> {
  return visible(s, actorId, [Handles.routeNotFound]);
}

export async function notFoundWayBackOffered(
  s: ProductHarness,
  actorId: string
): Promise<boolean> {
  return visible(s, actorId, [Handles.routeNotFoundAction]);
}

export const leaveAppOutdated = scenarioAction({
  name: 'leaveAppOutdated',
  act: async (s, actorId: string) => {
    await actorUi(s, actorId);
    await s.harness.appBuilds.set(actorId, 'outdated');
  },
});

export const updateApp = scenarioAction({
  name: 'updateApp',
  act: async (s, actorId: string) => {
    await s.harness.appBuilds.set(actorId, 'current');
    const modelled = caps(s).includes('partition');
    if (modelled) s.session.network.heal(HARNESS_PRIMARY_SERVER_ID, actorId);
    await s.runtime.restartActor(actorId);
    await actorUi(s, actorId);
    if (!modelled) await chooseOfflineCommand(s, actorId, false);
  },
});

export async function updateRequested(
  s: ProductHarness,
  actorId: string
): Promise<boolean> {
  return visible(s, actorId, [Handles.appUpdateRequired]);
}
