import { clientConfigTopic } from '@libs/app-config-shared-ts/sync-topics';
import { apiRequestAsyncLocalStorage } from '@libs/app-root-shared-ts/request-scope';
import { serverPubSub } from '@libs/pubsub-server-ts/server-pubsub';
import { notifyChannels } from '@pkgs/sync-engine-server-ts/notify-channels';

/** Best-effort system-topic push after client_config DOMAIN write. */
export async function notifyClientConfigChannels(label: string): Promise<void> {
  const store = apiRequestAsyncLocalStorage.getStore();
  if (store === undefined) return;
  const pubsub = serverPubSub();
  if (pubsub === undefined) return;
  await notifyChannels({
    pubsub,
    sql: store.sqlClient,
    topics: [clientConfigTopic()],
    label,
    now: () => store.clock.now(),
  });
}
