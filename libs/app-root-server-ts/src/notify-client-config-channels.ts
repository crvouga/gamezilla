import { clientConfigTopic } from '@libs/app-config-shared-ts/sync-topics';
import { apiRequestAsyncLocalStorage } from '@libs/app-root-shared-ts/request-scope';
import { serverPubSub } from '@libs/pubsub-server-ts/server-pubsub';
import type { PubSub } from '@pkgs/pubsub-root-shared-ts/interface';
import { notifyChannels } from '@pkgs/sync-engine-server-ts/notify-channels';

export async function notifyClientConfigChannels(
  label: string,
  explicitPubSub?: PubSub
): Promise<void> {
  const store = apiRequestAsyncLocalStorage.getStore();
  if (store === undefined) return;
  const pubsub = explicitPubSub ?? store.pubsub ?? serverPubSub();
  if (pubsub === undefined) return;
  await notifyChannels({
    pubsub,
    sql: store.sqlClient,
    topics: [clientConfigTopic()],
    label,
    now: () => store.clock.now(),
  });
}
