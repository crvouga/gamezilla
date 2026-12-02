import { expect, test } from 'bun:test';
import { present } from '@pkgs/assert-root-shared-ts/present';
import {
  createMessageNamespace,
  isPlainRecord,
} from '@pkgs/message-shared-ts/message';
import { OutboxConsumerRegistry } from '@pkgs/outbox-shared-ts/define-consumer';
import { drainOutbox } from '@pkgs/outbox-shared-ts/drain';
import { Outbox } from '@pkgs/outbox-shared-ts/outbox';
import { reconcileOutbox } from '@pkgs/outbox-shared-ts/reconcile';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import { SqlClientImplBunSqlite } from '@pkgs/sql-client-sqlite-root-server-ts/impl-bun-sqlite';
import sql from '@pkgs/sql-root-shared-ts/sql';

const ping = createMessageNamespace('worker')(
  'ping',
  (value): value is { n: number } =>
    isPlainRecord(value) && typeof value['n'] === 'number'
);

type Partition = {
  readonly db: SqlClient;
  readonly clock: { readonly now: () => number };
  readonly createId: () => string;
  readonly all: OutboxConsumerRegistry;
  readonly seen: string[];
};

async function openPartition(): Promise<Partition> {
  const db = SqlClientImplBunSqlite.open(':memory:');
  await db.connect();
  await reconcileOutbox(db);
  const clock = { now: () => Date.parse('2026-10-01T00:00:00.000Z') };
  let nextId = 0;
  const createId = () => `generated-${++nextId}`;
  const all = new OutboxConsumerRegistry();
  const seen: string[] = [];
  for (const id of ['export', 'erase'])
    all.register({
      id,
      on: ping,
      handler: async (_ctx, p) => {
        seen.push(`${id}:${p.n}`);
      },
    });
  return { db, clock, createId, all, seen };
}

function drainDeps(p: Partition) {
  return { db: p.db, clock: p.clock, createId: p.createId, registry: p.all };
}

async function sendAliceAndBob(p: Partition): Promise<void> {
  const outbox = new Outbox({
    tx: p.db,
    env: { now: () => new Date(p.clock.now()), createId: p.createId },
  });
  await outbox.send({ id: 'alice', message: ping({ n: 1 }) });
  await outbox.send({ id: 'bob', message: ping({ n: 2 }) });
}

async function expectEmptyPartitionIdle(p: Partition): Promise<void> {
  expect((await drainOutbox({ ...drainDeps(p), eventIds: [] })).processed).toBe(
    0
  );
  expect(
    await p.db.query(
      sql<{ event_id: string }>`SELECT event_id FROM outbox_deliveries`
    )
  ).toEqual([]);
}

async function expectWorkerClaimsOnlyAlice(p: Partition): Promise<void> {
  const worker = new OutboxConsumerRegistry();
  worker.register(present(p.all.get('export'), "all.get('export')"));
  expect(
    (
      await drainOutbox({
        ...drainDeps(p),
        registry: worker,
        eventIds: ['alice'],
      })
    ).processed
  ).toBe(1);
  expect(p.seen).toEqual(['export:1']);
  const untouched = await p.db.query(
    sql<{
      attempts: number;
    }>`SELECT attempts FROM outbox_deliveries WHERE consumer_id = ${'erase'} OR event_id = ${'bob'}`
  );
  expect(untouched.map((row) => row.attempts)).toEqual([0, 0, 0]);
}

test('a worker leaves another consumer and event partition unclaimed', async () => {
  // regression: outbox-worker-claimed-foreign-delivery
  const p = await openPartition();
  try {
    await sendAliceAndBob(p);
    // regression: outbox-empty-partition-materializes-foreign-deliveries
    await expectEmptyPartitionIdle(p);
    await drainOutbox({ ...drainDeps(p), limit: 0 });
    await expectWorkerClaimsOnlyAlice(p);
    expect((await drainOutbox(drainDeps(p))).processed).toBe(3);
    expect(p.seen).toContain('erase:1');
    expect(p.seen).toContain('erase:2');
    expect(p.seen).toContain('export:2');
  } finally {
    await p.db.disconnect();
  }
});
