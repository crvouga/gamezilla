import { apiRequestAsyncLocalStorage } from '@libs/app-root-shared-ts/request-scope';
import { serverPubSub } from '@libs/pubsub-server-ts/server-pubsub';
import { userTopic } from '@libs/sub-shared-ts/sync';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import { notifyChannels } from '@pkgs/sync-engine-server-ts/notify-channels';

export type NotifyUserChannelsOptions = {
  readonly tables?: readonly string[];
  readonly sql?: SqlClient;
  readonly now?: () => number;
};

export async function notifyUserChannels(
  userIds: readonly string[],
  label: string,
  options: NotifyUserChannelsOptions = {}
): Promise<void> {
  const store = apiRequestAsyncLocalStorage.getStore();
  const sql = options.sql ?? store?.sqlClient;
  const now =
    options.now ?? (store === undefined ? undefined : () => store.clock.now());
  if (sql === undefined || now === undefined) return;
  const topics = userIds
    .filter((id) => id.length > 0)
    .map((id) => userTopic(id));
  if (topics.length === 0) return;
  const pubsub = serverPubSub();
  if (pubsub === undefined) return;
  const tables = options.tables;
  await notifyChannels({
    pubsub,
    sql,
    topics,
    ...(tables !== undefined && tables.length > 0 ? { tables } : {}),
    label,
    now,
  });
}
