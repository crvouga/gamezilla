import { actorUi, scenarioAction } from '@libs/harness-ts/actor-ui';
import type { ProductHarness } from '@libs/harness-ts/harness';
import { HARNESS_PRIMARY_SERVER_ID } from '@libs/harness-ts/server-nodes';
import { openTab } from '@libs/harness-ts/shell-actions';
import { Handles } from '@libs/test-ids-shared-ts/handles';

const TROUBLE_MS = 1_000;

export const runIntoTrouble = scenarioAction({
  name: 'runIntoTrouble',
  act: async (s, actorId: string) => {
    await actorUi(s, actorId);
    s.harness.crash(HARNESS_PRIMARY_SERVER_ID);
    await s.session.advanceTime(TROUBLE_MS);
    s.harness.restart(HARNESS_PRIMARY_SERVER_ID);
    await s.session.waitForIdle();
  },
});

export const leaveForProfile = scenarioAction({
  name: 'leaveForProfile',
  act: async (s, actorId: string) => {
    await Promise.resolve(openTab.act(s, actorId, Handles.tabProfile));
  },
});

export async function preferencePlace(
  s: ProductHarness,
  actorId: string
): Promise<string> {
  const handle = s.actors.get(actorId);
  if (handle === undefined) return 'spaces';
  const path = await handle.currentPath();
  if (path.includes('profile')) return 'profile';
  if (path.includes('/more')) return 'settings';
  return 'spaces';
}
