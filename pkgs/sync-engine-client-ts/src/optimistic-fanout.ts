import type { PubSub } from '@pkgs/pubsub-root-shared-ts/interface';
import type { Topic } from '@pkgs/pubsub-root-shared-ts/topic';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import { withFrameworkTopicMap } from '@pkgs/sync-engine-shared-ts/framework-topic-map';
import { warnPush } from '@pkgs/sync-engine-shared-ts/is-pubsub-closed-error';
import type {
  Mutation,
  MutationEnv,
} from '@pkgs/sync-engine-shared-ts/mutations-types';
import { partitionFanoutRowsByTopic } from '@pkgs/sync-engine-shared-ts/partition-fanout-rows';
import { filterPublishableImages } from '@pkgs/sync-engine-shared-ts/row-image-guard';
import { fanoutRowsWithinCap } from '@pkgs/sync-engine-shared-ts/select-fanout-rows';
import type { TopicMap } from '@pkgs/sync-engine-shared-ts/topic-map';
import {
  topicMapCtxFromEnv,
  topicsFromWriteCapture,
} from '@pkgs/sync-engine-shared-ts/topic-map';
import type { WriteCaptureSnapshot } from '@pkgs/sync-engine-shared-ts/write-capture';

const MAX_OUTBOUND_LIVE = 256;

export type OptimisticFanoutPayload = {
  readonly pushSeq: '0';
  readonly optimistic: true;
  readonly tables?: readonly string[];
  readonly rows: Readonly<Record<string, readonly Record<string, unknown>[]>>;
};

export type OutboundLiveItem = {
  readonly topic: Topic;
  readonly payload: OptimisticFanoutPayload;
};

export type BuildOptimisticFanoutArgs = {
  readonly db: SqlClient;
  readonly env: MutationEnv;
  readonly capture: WriteCaptureSnapshot;
  readonly topicMap?: TopicMap;
};

export async function buildOptimisticFanout(
  args: BuildOptimisticFanoutArgs
): Promise<readonly OutboundLiveItem[]> {
  const { env, capture, topicMap } = args;
  if (capture.tables.length === 0) return [];
  const ctx = topicMapCtxFromEnv(env);
  const rows = filterPublishableImages(capture.images, topicMap, ctx);
  if (Object.keys(rows).length === 0) return [];
  if (!fanoutRowsWithinCap(rows)) return [];

  if (topicMap === undefined) return [];
  const scrubbedCapture: WriteCaptureSnapshot = {
    tables: Object.keys(rows).sort(),
    ids: capture.ids,
    images: rows,
  };
  const topics = await topicsFromWriteCapture({
    topicMap,
    capture: scrubbedCapture,
    ctx,
    db: args.db,
  });
  if (topics.length === 0) return [];

  const partitioned = await partitionFanoutRowsByTopic({
    topicMap,
    ctx,
    rows,
    db: args.db,
  });
  const items: OutboundLiveItem[] = [];
  for (const topic of topics) {
    const topicRows = partitioned.get(topic) ?? {};
    const tableNames = Object.keys(topicRows).sort((a, b) =>
      a < b ? -1 : a > b ? 1 : 0
    );
    if (tableNames.length === 0) continue;
    items.push({
      topic,
      payload: {
        pushSeq: '0',
        optimistic: true,
        tables: tableNames,
        rows: topicRows,
      },
    });
  }
  return items;
}

async function publishItems(
  pubsub: PubSub,
  items: readonly OutboundLiveItem[]
): Promise<void> {
  await Promise.all(
    items.map((item) =>
      pubsub.publish(item.topic, item.payload).catch((error: unknown) => {
        warnPush(`[push] optimistic publish failed ${item.topic}`, error);
      })
    )
  );
}

export type PublishOptimisticFanoutArgs = BuildOptimisticFanoutArgs & {
  readonly pubsub: PubSub;
};

export async function publishOptimisticFanout(
  args: PublishOptimisticFanoutArgs
): Promise<void> {
  if (args.pubsub.status() !== 'connected') return;
  const items = await buildOptimisticFanout(args);
  if (items.length === 0) return;
  await publishItems(args.pubsub, items);
}

export type OutboundLiveBuffer = {
  readonly enqueue: (items: readonly OutboundLiveItem[]) => void;
  readonly flush: (pubsub: PubSub) => Promise<void>;
  readonly clear: () => void;
};

export function createOutboundLiveBuffer(): OutboundLiveBuffer {
  const queue: OutboundLiveItem[] = [];
  return {
    enqueue(items) {
      for (const item of items) queue.push(item);
      const overflow = queue.length - MAX_OUTBOUND_LIVE;
      if (overflow > 0) queue.splice(0, overflow);
    },
    async flush(pubsub) {
      if (pubsub.status() !== 'connected' || queue.length === 0) return;
      const pending = queue.splice(0, queue.length);
      await publishItems(pubsub, pending);
    },
    clear() {
      queue.length = 0;
    },
  };
}

export function relayLocalMutationFanout(args: {
  readonly mutation: Mutation<unknown>;
  readonly capture: WriteCaptureSnapshot;
  readonly push:
    | { readonly rowImageFanout?: boolean; readonly topicMap?: TopicMap }
    | undefined;
  readonly db: SqlClient;
  readonly env: MutationEnv;
  readonly pubsub: PubSub | null;
  readonly outbound: OutboundLiveBuffer | null;
  readonly onError: (error: unknown) => void;
}): void {
  if (
    args.mutation.pendingUx === 'pending' ||
    args.mutation.pendingUx === 'local'
  )
    return;
  if (args.push === undefined || args.push.rowImageFanout !== true) return;
  const topicMap = withFrameworkTopicMap(args.push.topicMap);
  const fanoutArgs = {
    db: args.db,
    env: args.env,
    capture: args.capture,
    ...(topicMap !== undefined ? { topicMap } : {}),
  };
  const { pubsub, outbound } = args;
  if (pubsub !== null && pubsub.status() === 'connected') {
    void publishOptimisticFanout({ pubsub, ...fanoutArgs }).catch(args.onError);
    return;
  }
  if (outbound === null) return;
  void buildOptimisticFanout(fanoutArgs)
    .then((items) => {
      if (items.length === 0 || pubsub === null) return;
      outbound.enqueue(items);
      return outbound.flush(pubsub);
    })
    .catch(args.onError);
}
