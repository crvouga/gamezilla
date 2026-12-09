import type { PubSub } from '@pkgs/pubsub-root-shared-ts/interface';
import type { Topic } from '@pkgs/pubsub-root-shared-ts/topic';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import { warnPush } from '@pkgs/sync-engine-shared-ts/is-pubsub-closed-error';
import type { PushMessage, QueryRow } from '@pkgs/sync-engine-shared-ts/v2';
import { allocateTopicPushSeqs } from './allocate-topic-push-seq';

export type NotifyChannelsOptions = {
  readonly pubsub: PubSub | null;
  readonly sql: SqlClient;
  readonly topics: readonly Topic[];
  readonly tables?: readonly string[];
  readonly rows?: Readonly<Record<string, readonly QueryRow[]>>;
  readonly rowsByTopic?: ReadonlyMap<
    Topic,
    Readonly<Record<string, readonly QueryRow[]>>
  >;
  readonly label?: string;
  readonly now: () => number;
  readonly checkpoint?: string;
};

export async function notifyChannels(
  options: NotifyChannelsOptions
): Promise<void> {
  const label = options.label ?? 'notifyChannels';
  try {
    const pushSeqs = await allocateTopicPushSeqs(
      options.sql,
      options.topics,
      options.now
    );
    if (options.pubsub === null) return;
    await publishPushMessages({
      pubsub: options.pubsub,
      pushSeqs,
      ...(options.tables !== undefined ? { tables: options.tables } : {}),
      ...(options.rows !== undefined ? { rows: options.rows } : {}),
      ...(options.rowsByTopic === undefined
        ? {}
        : { rowsByTopic: options.rowsByTopic }),
      ...(options.checkpoint === undefined
        ? {}
        : { checkpoint: options.checkpoint }),
      label,
    });
  } catch (error: unknown) {
    warnPush(`[pubsub] allocate/publish failed label=${label}`, error);
  }
}

export async function publishPushMessages(options: {
  readonly pubsub: PubSub;
  readonly pushSeqs: ReadonlyMap<Topic, string>;
  readonly tables?: readonly string[];
  readonly rows?: Readonly<Record<string, readonly QueryRow[]>>;
  readonly rowsByTopic?: ReadonlyMap<
    Topic,
    Readonly<Record<string, readonly QueryRow[]>>
  >;
  readonly checkpoint?: string;
  readonly label?: string;
}): Promise<void> {
  const label = options.label ?? 'publishPushMessages';
  const messages = [...options.pushSeqs].map(([topic, pushSeq]) => {
    const topicRows = options.rowsByTopic?.get(topic) ?? options.rows;
    const tables =
      topicRows !== undefined && Object.keys(topicRows).length > 0
        ? Object.keys(topicRows).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
        : options.tables;
    const payload: PushMessage = {
      pushSeq,
      ...(tables !== undefined && tables.length > 0 ? { tables } : {}),
      ...(topicRows !== undefined && Object.keys(topicRows).length > 0
        ? { rows: topicRows }
        : {}),
      ...(options.checkpoint !== undefined
        ? { checkpoint: options.checkpoint }
        : {}),
    };
    return { topic, data: payload };
  });
  if (messages.length === 0) return;
  if (messages.length > 1 && options.pubsub.publishBatch !== undefined) {
    try {
      await options.pubsub.publishBatch(messages);
      return;
    } catch (error: unknown) {
      warnPush(`[pubsub] publishBatch failed label=${label}`, error);
      return;
    }
  }
  await Promise.all(
    messages.map(async ({ topic, data }) => {
      try {
        await options.pubsub.publish(topic, data);
      } catch (error: unknown) {
        warnPush(
          `[pubsub] publish failed topic=${topic} label=${label}`,
          error
        );
      }
    })
  );
}
