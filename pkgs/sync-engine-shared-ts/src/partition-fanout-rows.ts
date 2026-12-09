import { present } from '@pkgs/assert-root-shared-ts/present';
import type { Topic } from '@pkgs/pubsub-root-shared-ts/topic';

import type { MutationDb } from './mutations-types';
import type { TopicMap, TopicMapCtx } from './topic-map';
import { resolveTopicsByRow } from './topic-map';
import type { QueryRow } from './v2';

type TopicRowBag = Map<Topic, Record<string, QueryRow[]>>;

function appendRowToTopic(
  out: TopicRowBag,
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

function addRowToTopics(
  out: TopicRowBag,
  table: string,
  row: QueryRow,
  topics: readonly Topic[]
): void {
  const seen = new Set<Topic>();
  for (const topic of topics) {
    if (seen.has(topic)) continue;
    seen.add(topic);
    appendRowToTopic(out, topic, table, row);
  }
}

export async function partitionFanoutRowsByTopic(args: {
  readonly topicMap: TopicMap;
  readonly ctx: TopicMapCtx;
  readonly rows: Readonly<Record<string, readonly QueryRow[]>>;
  readonly db?: MutationDb;
}): Promise<Map<Topic, Record<string, QueryRow[]>>> {
  const entries = Object.entries(args.rows).flatMap(([table, tableRows]) => {
    const entry = args.topicMap[table];
    return entry === undefined ? [] : [{ table, tableRows, entry }];
  });
  const resolved = await Promise.all(
    entries.map(({ entry, tableRows }) =>
      resolveTopicsByRow({
        entry,
        rows: tableRows,
        ctx: args.ctx,
        ...(args.db === undefined ? {} : { db: args.db }),
      })
    )
  );
  const out: TopicRowBag = new Map();
  for (const [entryIndex, { table, tableRows }] of entries.entries()) {
    const topics = present(resolved[entryIndex], 'table topics');
    for (const [index, row] of tableRows.entries())
      addRowToTopics(out, table, row, present(topics[index], 'row topics'));
  }
  return out;
}
