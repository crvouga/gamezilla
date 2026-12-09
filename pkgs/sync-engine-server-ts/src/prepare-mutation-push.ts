import { present } from '@pkgs/assert-root-shared-ts/present';
import type { Topic } from '@pkgs/pubsub-root-shared-ts/topic';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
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
  resolveTopicsByRow,
  topicMapCtxFromEnv,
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

function appendRowToTopic(
  out: Map<Topic, Record<string, QueryRow[]>>,
  topic: Topic,
  table: string,
  row: QueryRow
): void {
  let bag = out.get(topic);
  if (bag === undefined) {
    bag = {};
    out.set(topic, bag);
  }
  const list = bag[table];
  if (list === undefined) {
    bag[table] = [row];
    return;
  }
  list.push(row);
}

type ResolvedTableTopics = {
  readonly table: string;
  readonly fanoutRows: readonly QueryRow[] | undefined;
  readonly rowTopics: readonly (readonly Topic[])[] | undefined;
  readonly fallbackTopics: readonly Topic[];
};

async function resolveTableTopicsOnce(args: {
  readonly db: SqlClient;
  readonly capture: WriteCaptureSnapshot;
  readonly fanoutRows: Record<string, QueryRow[]> | undefined;
  readonly topicMap: TopicMap;
  readonly ctx: TopicMapCtx;
}): Promise<readonly ResolvedTableTopics[]> {
  const { db, capture, fanoutRows, topicMap, ctx } = args;
  return Promise.all(
    capture.tables.map(async (table): Promise<ResolvedTableTopics> => {
      const entry = topicMap[table];
      if (entry === undefined) {
        return {
          table,
          fanoutRows: undefined,
          rowTopics: undefined,
          fallbackTopics: [],
        };
      }
      const rows = fanoutRows?.[table] ?? capture.images[table] ?? [];
      if (rows.length > 0) {
        const rowTopics = await resolveTopicsByRow({ entry, rows, ctx, db });
        return {
          table,
          fanoutRows: fanoutRows?.[table],
          rowTopics,
          fallbackTopics: [],
        };
      }
      return {
        table,
        fanoutRows: fanoutRows?.[table],
        rowTopics: undefined,
        fallbackTopics:
          entry.fallbackTopics === undefined ? [] : entry.fallbackTopics(ctx),
      };
    })
  );
}

function collectItemTopics(
  item: ResolvedTableTopics,
  topicSet: Set<Topic>,
  partitioned: Map<Topic, Record<string, QueryRow[]>>,
  hasFanoutRows: boolean
): void {
  if (item.rowTopics === undefined) {
    for (const topic of item.fallbackTopics) topicSet.add(topic);
    return;
  }
  for (const [index, topics] of item.rowTopics.entries()) {
    const seenForRow = new Set<Topic>();
    for (const topic of topics) {
      topicSet.add(topic);
      if (
        !hasFanoutRows ||
        item.fanoutRows === undefined ||
        seenForRow.has(topic)
      )
        continue;
      seenForRow.add(topic);
      appendRowToTopic(
        partitioned,
        topic,
        item.table,
        present(item.fanoutRows[index], 'fanout row')
      );
    }
  }
}

function collectTopicsAndPartition(args: {
  readonly resolved: readonly ResolvedTableTopics[];
  readonly topicMap: TopicMap;
  readonly ctx: TopicMapCtx;
  readonly hasFanoutRows: boolean;
}): {
  readonly topics: Topic[];
  readonly rowsByTopic?: Map<Topic, Record<string, QueryRow[]>>;
} {
  const topicSet = new Set<Topic>();
  const partitioned = new Map<Topic, Record<string, QueryRow[]>>();
  for (const item of args.resolved) {
    collectItemTopics(item, topicSet, partitioned, args.hasFanoutRows);
  }
  const topics = [...topicSet].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  if (!args.hasFanoutRows) return { topics };
  const rowsByTopic = filterPublishableTopics(
    partitioned,
    args.topicMap,
    args.ctx
  );
  return rowsByTopic.size > 0 ? { topics, rowsByTopic } : { topics };
}

async function resolveTopicsAndFanout(args: {
  readonly db: SqlClient;
  readonly capture: WriteCaptureSnapshot;
  readonly topicMap: TopicMap | undefined;
  readonly ctx: TopicMapCtx;
  readonly rowImageFanout: boolean;
}): Promise<{
  readonly topics: Topic[];
  readonly rows?: Record<string, QueryRow[]>;
  readonly rowsByTopic?: Map<Topic, Record<string, QueryRow[]>>;
}> {
  const scoped = scopeCaptureToTopicMap(args.capture, args.topicMap);
  const fanoutRows = args.rowImageFanout
    ? await fanoutRowsForCapture(args.db, scoped)
    : undefined;
  if (args.topicMap === undefined) {
    if (
      fanoutRows !== undefined &&
      filterPublishableImages(fanoutRows, undefined, args.ctx) === fanoutRows
    ) {
      return { topics: [], rows: fanoutRows };
    }
    return { topics: [] };
  }
  const resolved = await resolveTableTopicsOnce({
    db: args.db,
    capture: args.capture,
    fanoutRows,
    topicMap: args.topicMap,
    ctx: args.ctx,
  });
  return collectTopicsAndPartition({
    resolved,
    topicMap: args.topicMap,
    ctx: args.ctx,
    hasFanoutRows: fanoutRows !== undefined,
  });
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
  const { topics, rows, rowsByTopic } = await resolveTopicsAndFanout({
    db,
    capture,
    topicMap,
    ctx,
    rowImageFanout: args.rowImageFanout,
  });
  const pushSeqs = await allocateTopicPushSeqs(db, topics, args.now);
  return {
    tables: capture.tables,
    pushSeqs,
    ...(rows === undefined ? {} : { rows }),
    ...(rowsByTopic === undefined ? {} : { rowsByTopic }),
  };
}
