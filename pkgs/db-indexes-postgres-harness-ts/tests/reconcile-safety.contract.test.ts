import { afterAll, describe, expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createPostgresPort } from '@pkgs/db-indexes-postgres-shared-ts/create-postgres-port';
import { createHarnessClock } from '@pkgs/db-indexes-root-harness-ts/clock';
import { MIGRATE_RECONCILE_CONFIG } from '@pkgs/db-indexes-root-shared-ts/config';
import { fingerprintSql } from '@pkgs/db-indexes-root-shared-ts/fingerprint';
import { reconcileIndexes } from '@pkgs/db-indexes-root-shared-ts/reconcile';
import type { WorkloadManifest } from '@pkgs/db-indexes-root-shared-ts/types';
import { freePostgresPort } from '@pkgs/postgres-mockingbird-server-ts/free-port';
import { startMockingbirdPostgres } from '@pkgs/postgres-mockingbird-server-ts/start';
import { openPgClient } from '@pkgs/sql-client-postgres-server-ts/connect';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import { createPostgresDbScope } from '@pkgs/sql-client-root-shared-ts/postgres-db-scope';
import { unsafe } from '@pkgs/sql-root-shared-ts/sql';

const DAY_MS = 24 * 60 * 60 * 1000;
const NOTES_SQL = 'SELECT id FROM notes WHERE user_id = ?';
const CONFIG = { ...MIGRATE_RECONCILE_CONFIG, deprecationWindowDays: 1 };

const pg = await startMockingbirdPostgres({
  port: await freePostgresPort(),
  dataDir: join(tmpdir(), `pg-idx-safety-${randomUUID()}`),
});
const clients: SqlClient[] = [];

afterAll(async () => {
  for (const client of clients) await client.disconnect();
  await pg.stop();
});

const NOTES: WorkloadManifest = {
  version: 1,
  queries: [
    {
      name: 'notesByUser',
      hydrates: ['notes'],
      statements: [
        {
          index: 0,
          sql: NOTES_SQL,
          fingerprint: fingerprintSql(NOTES_SQL),
          weight: 1,
        },
      ],
    },
  ],
};
const NOTHING: WorkloadManifest = { version: 1, queries: [] };

async function connect(schema: string): Promise<SqlClient> {
  const opened = await openPgClient({
    connectionString: pg.url,
    dbScope: createPostgresDbScope(schema),
    ensureSchema: true,
  });
  clients.push(opened.sqlClient);
  return opened.sqlClient;
}

async function notesSchema() {
  const schema = `idx_${randomUUID().replaceAll('-', '').slice(0, 12)}`;
  const client = await connect(schema);
  await client.run(
    unsafe('CREATE TABLE notes (id text PRIMARY KEY, user_id text)')
  );
  const clock = createHarnessClock(1_000_000);
  const port = createPostgresPort(client, {
    clock,
    dbScope: createPostgresDbScope(schema),
  });
  return { schema, client, clock, port };
}

type Setup = Awaited<ReturnType<typeof notesSchema>>;

function reconcile(s: Setup, manifest: WorkloadManifest) {
  return reconcileIndexes({
    leaseOwner: 'test-reconciler',
    manifest,
    db: s.port,
    clock: s.clock,
    config: CONFIG,
    deadlineMs: 60_000,
  });
}

async function ownedIndexes(s: Setup): Promise<string[]> {
  return (await s.port.introspectIndexes())
    .filter((ix) => ix.isOwned)
    .map((ix) => ix.name);
}

async function deprecatedNotesIndex(s: Setup): Promise<string> {
  const created = await reconcile(s, NOTES);
  expect(created.completed.map((a) => a.kind)).toEqual(['create']);
  const [name] = await ownedIndexes(s);
  if (name === undefined) throw new Error('owned index was not created');
  const deprecated = await reconcile(s, NOTHING);
  expect(deprecated.completed.map((a) => a.kind)).toEqual(['deprecate']);
  return name;
}

describe('index retirement against a Postgres wire server', () => {
  test('index usage carries a stats epoch', async () => {
    const s = await notesSchema();
    const name = await deprecatedNotesIndex(s);
    const row = (await s.port.readIndexUsage()).find((u) => u.name === name);
    expect(typeof row?.epoch).toBe('string');
  });

  test('a quiet retired index is dropped once its window elapses', async () => {
    const s = await notesSchema();
    const name = await deprecatedNotesIndex(s);
    s.clock.advance(2 * DAY_MS);
    const report = await reconcile(s, NOTHING);
    expect(report.completed.map((a) => `${a.kind}:${a.name}`)).toEqual([
      `drop:${name}`,
    ]);
    expect(await ownedIndexes(s)).toEqual([]);
  });
});

describe('reconcile lease against a Postgres wire server', () => {
  test('a reconciler that cannot take the lease executes nothing', async () => {
    const s = await notesSchema();
    expect(await s.port.holdReconcileLease('someone-else', 60_000)).toBe(true);
    const blocked = await reconcile(s, NOTES);
    expect(blocked.completed).toEqual([]);
    expect(blocked.notes).toContain(
      'lease held by another reconciler: nothing executed'
    );
    expect(await ownedIndexes(s)).toEqual([]);
    await s.port.releaseReconcileLease('someone-else');
    const after = await reconcile(s, NOTES);
    expect(after.completed.map((a) => a.kind)).toEqual(['create']);
  });

  test('an expired lease can be taken over and fences out its old holder', async () => {
    const s = await notesSchema();
    expect(await s.port.holdReconcileLease('first', 1_000)).toBe(true);
    expect(await s.port.holdReconcileLease('second', 1_000)).toBe(false);
    s.clock.advance(1_001);
    expect(await s.port.holdReconcileLease('second', 1_000)).toBe(true);
    expect(await s.port.holdReconcileLease('first', 1_000)).toBe(false);
  });

  test('two reconcilers racing on separate connections build the index once', async () => {
    const s = await notesSchema();
    const other = createPostgresPort(await connect(s.schema), {
      clock: s.clock,
      dbScope: createPostgresDbScope(s.schema),
    });
    const [a, b] = await Promise.all([
      reconcile(s, NOTES),
      reconcileIndexes({
        leaseOwner: 'reconciler-b',
        manifest: NOTES,
        db: other,
        clock: s.clock,
        config: CONFIG,
        deadlineMs: 60_000,
      }),
    ]);
    const creates = [...a.completed, ...b.completed].filter(
      (x) => x.kind === 'create'
    );
    expect(creates).toHaveLength(1);
    expect([...a.failed, ...b.failed]).toEqual([]);
    expect(await ownedIndexes(s)).toHaveLength(1);
  });
});
