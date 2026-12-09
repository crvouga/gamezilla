import type { Topic } from '@pkgs/pubsub-root-shared-ts/topic';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import { partitionFanoutRowsByTopic } from '@pkgs/sync-engine-shared-ts/partition-fanout-rows';
import { filterPublishableImages } from '@pkgs/sync-engine-shared-ts/row-image-guard';
import {
  fanoutRowsForCapture,
  mergeAffectedRows,
} from '@pkgs/sync-engine-shared-ts/select-fanout-rows';
import type {
  TopicMap,
  TopicMapCtx,
} from '@pkgs/sync-engine-shared-ts/topic-map';
import {
  topicMapCtxFromEnv,
  topicsFromWriteCapture,
} from '@pkgs/sync-engine-shared-ts/topic-map';
import type { QueryRow } from '@pkgs/sync-engine-shared-ts/v2';
import type { WriteCaptureSnapshot } from '@pkgs/sync-engine-shared-ts/write-capture';
import { allocateTopicPushSeqs } from './allocate-topic-push-seq';

function byIdFor(
  imagesByTable: Map<string, Map<string, QueryRow>>,
  table: string
): Map<string, QueryRow> {
  const existing = imagesByTable.get(table);
  if (existing !== undefined) return existing;
  const byId = new Map<string, QueryRow>();
  imagesByTable.set(table, byId);
  return byId;
}

function rememberImage(byId: Map<string, QueryRow>, row: QueryRow): void {
  const id = String(row['id'] ?? '');
  if (id.length > 0) byId.set(id, { ...row });
}

function rememberImages(
  imagesByTable: Map<string, Map<string, QueryRow>>,
  images: WriteCaptureSnapshot['images']
): void {
  for (const [table, rows] of Object.entries(images)) {
    const byId = byIdFor(imagesByTable, table);
    for (const row of rows) rememberImage(byId, row);
  }
}

function mergeCaptures(
  captures: readonly WriteCaptureSnapshot[]
): WriteCaptureSnapshot {
  const tables = new Set<string>();
  const imagesByTable = new Map<string, Map<string, QueryRow>>();
  for (const capture of captures) {
    for (const table of capture.tables) tables.add(table);
    rememberImages(imagesByTable, capture.images);
  }
  const images: Record<string, QueryRow[]> = {};
  for (const [table, rows] of imagesByTable) images[table] = [...rows.values()];
  return {
    tables: [...tables].sort(),
    ids: mergeAffectedRows(captures.map((capture) => capture.ids)),
    images,
  };
}

function scopeCaptureToTopicMap(
  capture: WriteCaptureSnapshot,
  topicMap: TopicMap | undefined
): WriteCaptureSnapshot {
  if (topicMap === undefined) return capture;
  const tables = capture.tables.filter(
    (table) => topicMap[table] !== undefined
  );
  const ids: Record<string, readonly string[]> = {};
  const images: Record<string, readonly QueryRow[]> = {};
  for (const table of tables) {
    const tableIds = capture.ids[table];
    if (tableIds !== undefined) ids[table] = tableIds;
    const tableImages = capture.images[table];
    if (tableImages !== undefined) images[table] = tableImages;
  }
  return { tables, ids, images };
}

function filterPublishableTopics(
  partitioned: ReadonlyMap<Topic, Record<string, QueryRow[]>>,
  topicMap: TopicMap,
  ctx: TopicMapCtx
): Map<Topic, Record<string, QueryRow[]>> {
  const publishable = new Map<Topic, Record<string, QueryRow[]>>();
  for (const [topic, topicRows] of partitioned) {
    if (filterPublishableImages(topicRows, topicMap, ctx) === topicRows)
      publishable.set(topic, topicRows);
  }
  return publishable;
}

async function resolveFanoutImages(args: {
  readonly db: SqlClient;
  readonly capture: WriteCaptureSnapshot;
  readonly topicMap: TopicMap | undefined;
  readonly ctx: TopicMapCtx;
  readonly rowImageFanout: boolean;
}) {
  if (!args.rowImageFanout) return {};
  const scoped = scopeCaptureToTopicMap(args.capture, args.topicMap);
  if (scoped.tables.length === 0) return {};
  const rows = await fanoutRowsForCapture(args.db, scoped);
  if (rows === undefined) return {};
  if (args.topicMap === undefined) {
    return filterPublishableImages(rows, undefined, args.ctx) === rows
      ? { rows }
      : {};
  }
  const partitioned = await partitionFanoutRowsByTopic({
    topicMap: args.topicMap,
    ctx: args.ctx,
    rows,
    db: args.db,
  });
  const rowsByTopic = filterPublishableTopics(
    partitioned,
    args.topicMap,
    args.ctx
  );
  return rowsByTopic.size > 0 ? { rowsByTopic } : {};
}

export async function prepareMutationPush(args: {
  readonly db: SqlClient;
  readonly auth: TopicMapCtx;
  readonly captures: readonly WriteCaptureSnapshot[];
  readonly topicMap: TopicMap | undefined;
  readonly rowImageFanout: boolean;
  readonly now: () => number;
}) {
  const { db, topicMap } = args;
  const capture = mergeCaptures(args.captures);
  const ctx = topicMapCtxFromEnv(args.auth);
  const topics =
    topicMap === undefined
      ? []
      : await topicsFromWriteCapture({ topicMap, capture, ctx, db });
  const images = await resolveFanoutImages({
    db,
    capture,
    topicMap,
    ctx,
    rowImageFanout: args.rowImageFanout,
  });
  const pushSeqs = await allocateTopicPushSeqs(db, topics, args.now);
  return { tables: capture.tables, pushSeqs, ...images };
}
