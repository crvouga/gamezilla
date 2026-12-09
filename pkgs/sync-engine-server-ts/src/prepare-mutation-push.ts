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

function appendTopicRow(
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
  readonly entry: TopicMap[string];
  readonly rows: readonly QueryRow[];
  readonly perRow: readonly (readonly Topic[])[];
};

function recordRowTopics(args: {
  readonly table: string;
  readonly row: QueryRow;
  readonly rowTopics: readonly Topic[];
  readonly recordTopics: boolean;
  readonly recordFanout: boolean;
  readonly topicSet: Set<Topic>;
  readonly partitioned: Map<Topic, Record<string, QueryRow[]>>;
}): void {
  const seen = new Set<Topic>();
  for (const topic of args.rowTopics) {
    if (seen.has(topic)) continue;
    seen.add(topic);
    if (args.recordTopics) args.topicSet.add(topic);
    if (args.recordFanout) {
      appendTopicRow(args.partitioned, topic, args.table, args.row);
    }
  }
}

function collectTopicsAndFanout(args: {
  readonly resolved: readonly ResolvedTableTopics[];
  readonly capture: WriteCaptureSnapshot;
  readonly fanoutRows: Readonly<Record<string, QueryRow[]>> | undefined;
  readonly ctx: TopicMapCtx;
}) {
  const topicSet = new Set<Topic>();
  const partitioned = new Map<Topic, Record<string, QueryRow[]>>();
  for (const { table, entry, rows, perRow } of args.resolved) {
    const hasImages = (args.capture.images[table]?.length ?? 0) > 0;
    if (!hasImages && entry.fallbackTopics !== undefined) {
      for (const topic of entry.fallbackTopics(args.ctx)) topicSet.add(topic);
    }
    const recordTopics = hasImages || entry.fallbackTopics === undefined;
    const recordFanout = args.fanoutRows?.[table] !== undefined;
    for (const [rowIndex, row] of rows.entries()) {
      recordRowTopics({
        table,
        row,
        rowTopics: present(perRow[rowIndex], 'resolved row topics'),
        recordTopics,
        recordFanout,
        topicSet,
        partitioned,
      });
    }
  }
  return {
    topics: [...topicSet].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)),
    partitioned,
  };
}

async function resolveTopicsAndFanout(args: {
  readonly db: SqlClient;
  readonly capture: WriteCaptureSnapshot;
  readonly topicMap: TopicMap;
  readonly ctx: TopicMapCtx;
  readonly rowImageFanout: boolean;
}) {
  const { db, capture, topicMap, ctx, rowImageFanout } = args;
  const fanoutRows = rowImageFanout
    ? await fanoutRowsForCapture(db, scopeCaptureToTopicMap(capture, topicMap))
    : undefined;
  const tableEntries = capture.tables.flatMap((table) => {
    const entry = topicMap[table];
    if (entry === undefined) return [];
    const rows = fanoutRows?.[table] ?? capture.images[table] ?? [];
    return [{ table, entry, rows }];
  });
  const resolved = await Promise.all(
    tableEntries.map(async ({ table, entry, rows }) => ({
      table,
      entry,
      rows,
      perRow:
        rows.length > 0
          ? await resolveTopicsByRow({ entry, rows, ctx, db })
          : [],
    }))
  );
  const { topics, partitioned } = collectTopicsAndFanout({
    resolved,
    capture,
    fanoutRows,
    ctx,
  });
  const rowsByTopic =
    fanoutRows === undefined
      ? undefined
      : filterPublishableTopics(partitioned, topicMap, ctx);
  return {
    topics,
    ...(rowsByTopic !== undefined && rowsByTopic.size > 0
      ? { rowsByTopic }
      : {}),
  };
}

async function resolveUnmappedFanout(args: {
  readonly db: SqlClient;
  readonly capture: WriteCaptureSnapshot;
  readonly ctx: TopicMapCtx;
  readonly rowImageFanout: boolean;
}) {
  if (!args.rowImageFanout) return {};
  const rows = await fanoutRowsForCapture(args.db, args.capture);
  if (rows === undefined) return {};
  return filterPublishableImages(rows, undefined, args.ctx) === rows
    ? { rows }
    : {};
}

export type PreparedMutationPush = {
  readonly tables: readonly string[];
  readonly pushSeqs: ReadonlyMap<Topic, string>;
  readonly rows?: Readonly<Record<string, readonly QueryRow[]>>;
  readonly rowsByTopic?: ReadonlyMap<Topic, Record<string, QueryRow[]>>;
};

export async function prepareMutationPush(args: {
  readonly db: SqlClient;
  readonly auth: TopicMapCtx;
  readonly captures: readonly WriteCaptureSnapshot[];
  readonly topicMap: TopicMap | undefined;
  readonly rowImageFanout: boolean;
  readonly now: () => number;
}): Promise<PreparedMutationPush> {
  const { db, topicMap } = args;
  const capture = mergeCaptures(args.captures);
  const ctx = topicMapCtxFromEnv(args.auth);
  if (topicMap === undefined) {
    const images = await resolveUnmappedFanout({
      db,
      capture,
      ctx,
      rowImageFanout: args.rowImageFanout,
    });
    return {
      tables: capture.tables,
      pushSeqs: new Map<Topic, string>(),
      ...images,
    };
  }
  const { topics, rowsByTopic } = await resolveTopicsAndFanout({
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
    ...(rowsByTopic === undefined ? {} : { rowsByTopic }),
  };
}
