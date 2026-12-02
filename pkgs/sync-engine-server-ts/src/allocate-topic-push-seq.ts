import { present } from '@pkgs/assert-root-shared-ts/present';
import type { Topic } from '@pkgs/pubsub-root-shared-ts/topic';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import sql, { join } from '@pkgs/sql-root-shared-ts/sql';

import { managedUpdatedAtIso } from '@pkgs/sync-engine-shared-ts/managed-columns';
import { topicRowId } from '@pkgs/sync-engine-shared-ts/tables';

export async function allocateTopicPushSeq(
  db: SqlClient,
  topic: Topic,
  now: () => number
): Promise<string> {
  const ts = managedUpdatedAtIso(now);
  const rows = await db.query(sql<{ n: number | string | bigint }>`
    INSERT INTO sync_engine_topic_seq (
      id, topic, n, created_at, updated_at, deleted_at
    )
    VALUES (
      ${topicRowId(topic)},
      ${topic},
      1,
      ${ts},
      ${ts},
      ${null}
    )
    ON CONFLICT (id) DO UPDATE
      SET n = sync_engine_topic_seq.n + CAST(1 AS BIGINT),
          updated_at = ${ts},
          deleted_at = NULL
    RETURNING n
  `);
  const n = rows[0]?.n;
  if (n === undefined) {
    throw new Error(`allocateTopicPushSeq: no row for topic=${topic}`);
  }
  return String(n);
}

function dedupeTopics(topics: readonly Topic[]): Topic[] {
  const out: Topic[] = [];
  const seen = new Set<Topic>();
  for (const topic of topics) {
    if (seen.has(topic)) continue;
    seen.add(topic);
    out.push(topic);
  }
  return out;
}

export async function allocateTopicPushSeqs(
  db: SqlClient,
  topics: readonly Topic[],
  now: () => number
): Promise<ReadonlyMap<Topic, string>> {
  const unique = dedupeTopics(topics);
  const out = new Map<Topic, string>();
  if (unique.length === 0) return out;
  if (unique.length === 1) {
    const topic = present(unique[0], 'the only topic');
    out.set(topic, await allocateTopicPushSeq(db, topic, now));
    return out;
  }

  const ts = managedUpdatedAtIso(now);
  const valueFrags = unique.map(
    (topic) => sql`(${topicRowId(topic)}, ${topic}, 1, ${ts}, ${ts}, ${null})`
  );
  const rows = await db.query(sql<{
    topic: string;
    n: number | string | bigint;
  }>`
    INSERT INTO sync_engine_topic_seq (
      id, topic, n, created_at, updated_at, deleted_at
    )
    VALUES ${join(valueFrags)}
    ON CONFLICT (id) DO UPDATE
      SET n = sync_engine_topic_seq.n + CAST(1 AS BIGINT),
          updated_at = ${ts},
          deleted_at = NULL
    RETURNING topic, n
  `);
  for (const row of rows) {
    out.set(row.topic, String(row.n));
  }
  for (const topic of unique) {
    if (out.has(topic)) continue;
    out.set(topic, await allocateTopicPushSeq(db, topic, now));
  }
  return out;
}
