import {
  DEVICE_ID_KEY,
  SESSION_TOKEN_KEY,
} from '@libs/auth-shared-ts/auth-storage-keys';
import { refreshActorConnection } from '@libs/harness-ts/actions';
import {
  ensureActor,
  scenarioAction,
  waitForActorRestart,
} from '@libs/harness-ts/actor-ui';
import { signInWithGoogleAsAccount } from '@libs/harness-ts/auth-actions';
import type { ProductHarness } from '@libs/harness-ts/harness';
import { createSpace } from '@libs/spaces-harness-ts/space-actions';
import { readSpaceLink } from '@libs/spaces-harness-ts/spaces-ui-reads';
import { presentValue } from './present-value';
export const prepareOldDevice = scenarioAction({
  name: 'prepareOldDevice',
  act: async (s, actor: string) => {
    await ensureActor(s, `${actor}_phone`);
    await Promise.resolve(
      signInWithGoogleAsAccount.act(s, `${actor}_phone`, actor)
    );
    s.harness.partition(`${actor}_phone`, 'server-a');
    s.harness.partition(`${actor}_phone`, 'server-b');
  },
});
export const tryDeletedDeviceJoin = scenarioAction({
  name: 'tryDeletedDeviceJoin',
  act: async (s, actor: string) => {
    await Promise.resolve(createSpace.act(s, 'bob'));
    const id = `${actor}_phone`;
    const env = await s.harness.client(id);
    const token = env.secureStorage.getValue(SESSION_TOKEN_KEY);
    const device = env.secureStorage.getValue(DEVICE_ID_KEY);
    const link = await readSpaceLink(s, 'bob');
    const spaceId = link?.split('/').at(-1);
    if (!spaceId) throw new Error('Open space missing');
    s.harness.heal(id, 'server-a');
    s.harness.heal(id, 'server-b');
    await Promise.resolve(refreshActorConnection.act(s, id));
    const response = await env.server('http://harness.local/api/mutations', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-sync-protocol': '4',
        'x-anon-id': String(device),
        Authorization: `Bearer ${String(token)}`,
      },
      body: JSON.stringify({
        mutations: [
          {
            id: s.session.ports.createId(),
            name: 'joinSpace',
            args: { spaceId },
            clientId: String(device),
            seq: 1,
            createdAt: new Date(s.harness.clock.now()).toISOString(),
          },
        ],
      }),
    });
    s.probes.deletedDeviceReply = {
      status: response.status,
      body: await response.json(),
    };
  },
});
export const deletedDeviceReply = (s: ProductHarness) =>
  s.probes.deletedDeviceReply;
const DELETED_PROFILE_WAIT_MS = 15_000;

export const openDeletedProfile = scenarioAction({
  name: 'openDeletedProfile',
  act: async (s, actor: string, account: string) => {
    await ensureActor(s, actor);
    const handle = presentValue(s.actors.get(actor), 's.actors.get(actor)');
    await handle.openLink(`/profile/user/${account}`);
    await waitForActorRestart(s, handle);
    await handle.ui
      .get('friend-profile-unavailable')
      .expect.visible({ timeoutMs: DELETED_PROFILE_WAIT_MS });
  },
});
export async function deletedProfileNotice(s: ProductHarness, actor: string) {
  return presentValue(s.actors.get(actor), 's.actors.get(actor)')
    .ui.get('friend-profile-unavailable')
    .text();
}
