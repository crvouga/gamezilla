import { afterAll, expect, test } from 'bun:test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { freePostgresPort } from '@pkgs/postgres-mockingbird-server-ts/free-port';
import { startMockingbirdPostgres } from '@pkgs/postgres-mockingbird-server-ts/start';
import { openPgClientWithReadLanes } from '@pkgs/sql-client-postgres-server-ts/connect';
import { withReadLanes } from '@pkgs/sql-client-postgres-server-ts/read-lanes';
import type {
  PostgresSqlClient,
  SqlClient,
} from '@pkgs/sql-client-root-shared-ts/interface';
import { createPostgresDbScope } from '@pkgs/sql-client-root-shared-ts/postgres-db-scope';
import sql from '@pkgs/sql-root-shared-ts/sql';

const dbScope = createPostgresDbScope('public');

type Row = { readonly id: string };

type Connection = {
  readonly waiting: (() => void)[];
  readonly statements: string[];
  closed: boolean;
};

const MAX_TURNS = 200;

async function yieldMicrotasks(): Promise<void> {
  for (let step = 0; step < 20; step += 1) await Promise.resolve();
}

function oneStatementAtATimeProxy() {
  const connections: Connection[] = [];
  const open = (): PostgresSqlClient => {
    const connection: Connection = {
      waiting: [],
      statements: [],
      closed: false,
    };
    connections.push(connection);
    const send = (statement: string): Promise<void> =>
      new Promise((resolve) => {
        connection.statements.push(statement);
        connection.waiting.push(resolve);
      });
    const client: PostgresSqlClient = {
      dbScope,
      connect: async () => undefined,
      disconnect: async () => {
        connection.closed = true;
      },
      query: async (query) => {
        await send(query.sql);
        return [];
      },
      run: async (query) => {
        await send(query.sql);
        return { changes: 0, lastInsertRowid: 0 };
      },
      transaction: (fn) => fn(client),
      prepare: () => {
        throw new Error('unused');
      },
    };
    return client;
  };

  const roundTrips = async (work: Promise<unknown>): Promise<number> => {
    let settled = false;
    const done = work.finally(() => {
      settled = true;
    });
    let rounds = 0;
    for (let turn = 0; turn < MAX_TURNS && !settled; turn += 1) {
      await yieldMicrotasks();
      const answered = connections.flatMap(
        (connection) => connection.waiting.shift() ?? []
      );
      if (answered.length > 0) rounds += 1;
      for (const answer of answered) answer();
    }
    expect(settled).toBe(true);
    await done;
    return rounds;
  };

  return { connections, open, roundTrips };
}

function lanesOver(
  proxy: ReturnType<typeof oneStatementAtATimeProxy>,
  connections: number
): SqlClient {
  return withReadLanes({
    primary: proxy.open(),
    openLane: async () => proxy.open(),
    connections,
  });
}

function loadBatch(db: SqlClient, count: number): Promise<unknown> {
  return Promise.all(
    Array.from({ length: count }, () =>
      db.query(sql<Row>`SELECT id FROM games`)
    )
  );
}

// regression: load-batch-queued-on-one-database-connection
test('a load batch is answered over several connections instead of one statement at a time', async () => {
  const single = oneStatementAtATimeProxy();
  expect(await single.roundTrips(loadBatch(single.open(), 40))).toBe(40);

  const proxy = oneStatementAtATimeProxy();
  const db = lanesOver(proxy, 4);
  expect(await proxy.roundTrips(loadBatch(db, 40))).toBe(10);
  expect(proxy.connections).toHaveLength(4);

  await db.disconnect();
  expect(proxy.connections.map((c) => c.closed)).toEqual([
    true,
    true,
    true,
    true,
  ]);
});

test('reads that follow one another open no extra connection', async () => {
  const proxy = oneStatementAtATimeProxy();
  const db = lanesOver(proxy, 4);
  await proxy.roundTrips(db.query(sql<Row>`SELECT 1`));
  await proxy.roundTrips(db.query(sql<Row>`SELECT 2`));
  expect(proxy.connections).toHaveLength(1);
});

test('writes, locking reads and reads behind them stay on the first connection', async () => {
  const proxy = oneStatementAtATimeProxy();
  const db = lanesOver(proxy, 4);
  await proxy.roundTrips(
    Promise.all([
      db.run(sql`INSERT INTO games (id) VALUES ('a')`),
      db.query(sql<Row>`UPDATE games SET id = 'b' RETURNING id`),
      db.query(sql<Row>`SELECT id FROM games FOR UPDATE`),
      db.transaction((tx) => tx.query(sql<Row>`SELECT id FROM games`)),
      db.query(sql<Row>`SELECT id, updated_at, deleted_at FROM games`),
    ])
  );
  expect(proxy.connections).toHaveLength(1);
  expect(proxy.connections[0]?.statements).toHaveLength(5);
});

test('reads are still answered when another connection cannot be opened', async () => {
  const proxy = oneStatementAtATimeProxy();
  const db = withReadLanes({
    primary: proxy.open(),
    openLane: async () => {
      throw new Error('too many connections');
    },
    connections: 4,
  });
  await proxy.roundTrips(loadBatch(db, 8));
  expect(proxy.connections[0]?.statements).toHaveLength(8);
  await db.disconnect();
  expect(proxy.connections[0]?.closed).toBe(true);
});

const pg = await startMockingbirdPostgres({
  port: await freePostgresPort(),
  dataDir: mkdtempSync(join(tmpdir(), 'pg-read-lanes-')),
});

afterAll(async () => {
  await pg.stop();
});

test('an opened Postgres client spreads a read batch over its own sessions', async () => {
  const { sqlClient } = await openPgClientWithReadLanes({
    connectionString: pg.url,
    dbScope,
    skipDefaultPublicPin: true,
    clientOptions: { pipeline: true },
    connections: 4,
  });
  try {
    const rows = await Promise.all(
      Array.from({ length: 16 }, () =>
        sqlClient.query(sql<{ pid: number }>`SELECT pg_backend_pid() AS pid`)
      )
    );
    expect(new Set(rows.map((row) => Number(row[0]?.pid))).size).toBe(4);
  } finally {
    await sqlClient.disconnect();
  }
});
