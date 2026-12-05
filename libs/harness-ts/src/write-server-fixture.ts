import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import type { Sql } from '@pkgs/sql-root-shared-ts/sql';
import { notifyChannels } from '@pkgs/sync-engine-server-ts/notify-channels';
import { classify } from '@pkgs/sync-engine-shared-ts/classify';
import type { TopicMap } from '@pkgs/sync-engine-shared-ts/topic-map';
import { topicsFromWriteCapture } from '@pkgs/sync-engine-shared-ts/topic-map';
import type { WriteCaptureBag } from '@pkgs/sync-engine-shared-ts/write-capture';
import { createWriteCaptureBag } from '@pkgs/sync-engine-shared-ts/write-capture';
import type { ProductHarness } from './harness';

type CaptureScope = { readonly wrap: (db: SqlClient) => SqlClient };

function captureClient(db: SqlClient, capture: WriteCaptureBag): SqlClient {
  return captureScope(capture).wrap(db);
}

function captureScope(capture: WriteCaptureBag): CaptureScope {
  const scope: CaptureScope = {
    wrap: (db) => wrapClient(db, capture, scope),
  };
  return scope;
}

function wrapClient(
  db: SqlClient,
  capture: WriteCaptureBag,
  scope: CaptureScope
): SqlClient {
  const record = (query: Sql<unknown>) => {
    const statement = classify(query);
    if (statement.kind === 'write') capture.touch(statement.table);
  };
  return {
    connect: () => db.connect(),
    disconnect: () => db.disconnect(),
    query: async (query) => {
      const result = await db.query(query);
      record(query);
      return result;
    },
    run: async (query) => {
      const result = await db.run(query);
      record(query);
      return result;
    },
    prepare: (query) => {
      const statement = db.prepare(query);
      return {
        query: async (params) => {
          const result = await statement.query(params);
          record(query);
          return result;
        },
        run: async (params) => {
          const result = await statement.run(params);
          record(query);
          return result;
        },
      };
    },
    transaction: (body) => db.transaction((tx) => body(scope.wrap(tx))),
  };
}

export async function writeServerFixture(
  s: ProductHarness,
  topicMap: TopicMap,
  write: (db: SqlClient) => Promise<void>
): Promise<void> {
  const pubsub = s.harness.server.events;
  if (pubsub === null) throw new Error('Server fixture needs pubsub');
  const db = s.harness.serverSql.sqlClient;
  const capture = createWriteCaptureBag();
  await write(captureClient(db, capture));
  const snapshot = capture.snapshot();
  await notifyChannels({
    pubsub,
    sql: db,
    topics: await topicsFromWriteCapture({
      topicMap,
      capture: snapshot,
      ctx: {
        actorId: 'server-fixture',
        deviceId: 'server-fixture',
        accountId: null,
        isAnon: false,
      },
    }),
    tables: snapshot.tables,
    now: s.harness.clock.now,
    label: 'server-fixture',
  });
}
