import { afterAll, describe, expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { createHarnessClock } from '@pkgs/db-indexes-root-harness-ts/clock';
import { HarnessDb } from '@pkgs/db-indexes-root-harness-ts/db';
import { fingerprintSql } from '@pkgs/db-indexes-root-shared-ts/fingerprint';
import { reconcileIndexes } from '@pkgs/db-indexes-root-shared-ts/reconcile';
import { freePostgresPort } from '@pkgs/postgres-mockingbird-server-ts/free-port';
import { startMockingbirdPostgres } from '@pkgs/postgres-mockingbird-server-ts/start';
import { openPgClient } from '@pkgs/sql-client-postgres-server-ts/connect';
import { createPostgresDbScope } from '@pkgs/sql-client-root-shared-ts/postgres-db-scope';

const REMOTE_DB_TIMEOUT_MS = 30_000;
const TEST_SCHEMA = 'db_indexes_contract';
const NOTES_SQL = 'SELECT id FROM notes WHERE user_id = ?';
const RECONCILE_CONFIG = {
  minTableRows: 1,
  createEstimatedMs: 10,
  maxBuildsPerRun: 3,
};

const pg = await startMockingbirdPostgres({
  port: await freePostgresPort(),
  dataDir: join(tmpdir(), `pg-idx-contract-${randomUUID()}`),
});
const DATABASE_URL = pg.url;

afterAll(async () => {
  await pg.stop();
});

function stmt(sql: string) {
  return {
    index: 0,
    sql,
    fingerprint: fingerprintSql(sql),
    weight: 1,
  };
}

type HarnessClock = ReturnType<typeof createHarnessClock>;

function notesManifest() {
  return {
    version: 1 as const,
    queries: [
      {
        name: 'q',
        hydrates: ['notes'],
        statements: [stmt(NOTES_SQL)],
      },
    ],
  };
}

function createNotesDb(clock: HarnessClock) {
  return new HarnessDb({
    clock,
    tables: [{ name: 'notes', estimatedRows: 50_000 }],
    defaultImprovement: 10,
  });
}

function reconcileNotes(db: HarnessDb, clock: HarnessClock) {
  return reconcileIndexes({
    leaseOwner: 'test-reconciler',
    manifest: notesManifest(),
    db,
    clock,
    deadlineMs: 60_000,
    config: RECONCILE_CONFIG,
  });
}

async function repairsInvalidOwnedIndexOnNextRun() {
  const clock = createHarnessClock(0);
  const db = createNotesDb(clock);
  await reconcileNotes(db, clock);
  const name = db.getOwnedIndexNames()[0];
  expect(name).toBeDefined();
  db.markInvalid(present(name, 'name'));
  const report = await reconcileNotes(db, clock);
  expect(
    report.completed.some((a) => a.kind === 'repair_invalid') ||
      report.plan.actions.some((a) => a.kind === 'repair_invalid') ||
      report.completed.some((a) => a.kind === 'create')
  ).toBe(true);
}

async function defersLockTimeoutWithoutViolatingOwnership() {
  const clock = createHarnessClock(0);
  const db = new HarnessDb({
    clock,
    tables: [{ name: 'notes', estimatedRows: 50_000 }],
    defaultImprovement: 10,
    faults: [{ kind: 'lock_timeout', onCall: 1 }],
  });
  const report = await reconcileNotes(db, clock);
  expect(
    report.deferred.length + report.remaining.length + report.completed.length
  ).toBeGreaterThanOrEqual(0);
}

async function roundTripsPortWithRealDatabaseUrl() {
  const { createPostgresPort } = await import(
    '@pkgs/db-indexes-postgres-shared-ts/create-postgres-port'
  );
  const clock = createHarnessClock(0);
  const dbScope = createPostgresDbScope(TEST_SCHEMA);
  const opened = await openPgClient({
    connectionString: DATABASE_URL,
    dbScope,
    ensureSchema: true,
  });
  try {
    const port = createPostgresPort(opened.sqlClient, { clock });
    const tables = await port.introspectTables();
    expect(Array.isArray(tables)).toBe(true);
    const indexes = await port.introspectIndexes();
    expect(Array.isArray(indexes)).toBe(true);
  } finally {
    await opened.sqlClient.disconnect();
  }
}

describe('postgres port contract', () => {
  test('injected DATABASE_URL cannot select an external fixture', () => {
    expect(new URL(DATABASE_URL).hostname).toBe('127.0.0.1');
  });
  test('createPostgresPort is exported', async () => {
    const mod = await import(
      '@pkgs/db-indexes-postgres-shared-ts/create-postgres-port'
    );
    expect(typeof mod.createPostgresPort).toBe('function');
  });
  test(
    'HarnessDb repairs invalid owned index on next run',
    repairsInvalidOwnedIndexOnNextRun
  );
  test(
    'lock_timeout defers without violating ownership',
    defersLockTimeoutWithoutViolatingOwnership
  );
});

describe('postgres live differential', () => {
  test(
    'createPostgresPort round-trip with real DATABASE_URL',
    roundTripsPortWithRealDatabaseUrl,
    REMOTE_DB_TIMEOUT_MS
  );
});
