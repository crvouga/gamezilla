import { describe, expect, test } from 'bun:test';
import { createMockingbirdPostgresTestClient } from '@pkgs/db-schema-postgres-server-ts/mockingbird-postgres-test-client';
import { postgres } from '@pkgs/db-schema-postgres-shared-ts/driver';
import { defineTable } from '@pkgs/db-schema-root-shared-ts/define-table';
import {
  createRecordingPostgresClient,
  type RecordingSqlClient,
} from '@pkgs/db-schema-root-shared-ts/fake-sql-client';
import { registerTables } from '@pkgs/db-schema-root-shared-ts/register-tables';
import type { PostgresSqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import sql, { join } from '@pkgs/sql-root-shared-ts/sql';

const ROWS = 2500;
const CHUNK = 500;

async function insertEntryRows(sqlClient: PostgresSqlClient): Promise<void> {
  const chunkCount = Math.ceil(ROWS / CHUNK);
  for (let chunk = 0; chunk < chunkCount; chunk++) {
    const start = chunk * CHUNK;
    const tuples = [];
    for (let i = start; i < Math.min(start + CHUNK, ROWS); i++) {
      const id = `r${String(i).padStart(4, '0')}`;
      tuples.push(sql`(${id}, ${`label-${i}`})`);
    }
    await sqlClient.run(
      sql`INSERT INTO entries (id, label) VALUES ${join(tuples, ', ')}`
    );
  }
}

function countUpdateRuns(recording: RecordingSqlClient): number {
  return recording.calls.filter(
    (c) => c.kind === 'run' && /^UPDATE\b/i.test(c.sql)
  ).length;
}

async function backfillsEveryMatchingRow(): Promise<void> {
  const harness = await createMockingbirdPostgresTestClient('backfill_batch');
  try {
    const v1 = registerTables([
      defineTable({
        domain: 'entries',
        name: 'entries',
        columns: { label: 'text' },
      }),
    ]);
    await postgres(v1, harness.sqlClient, {
      skipAdvisoryLock: true,
    }).reconcile();
    await insertEntryRows(harness.sqlClient);

    const recording = createRecordingPostgresClient(
      harness.sqlClient.dbScope,
      harness.sqlClient
    );
    const v2 = registerTables([
      defineTable({
        domain: 'entries',
        name: 'entries',
        columns: {
          label: 'text',
          label_copy: { type: 'text', backfill: { from: 'label' } },
        },
      }),
    ]);
    await postgres(v2, recording, {
      skipAdvisoryLock: true,
      alreadyInTransaction: true,
    }).reconcile();

    expect(countUpdateRuns(recording)).toBeGreaterThan(1);

    const rows = await harness.sqlClient.query<{
      id: string;
      label: string;
      label_copy: string | null;
    }>(sql`SELECT id, label, label_copy FROM entries ORDER BY id`);
    expect(rows.length).toBe(ROWS);
    expect(rows.filter((r) => r.label_copy !== r.label)).toEqual([]);
  } finally {
    await harness.close();
  }
}

async function nullYieldingBackfillTerminates(): Promise<void> {
  const harness = await createMockingbirdPostgresTestClient('backfill_null');
  try {
    const v1 = registerTables([
      defineTable({
        domain: 'entries',
        name: 'entries',
        columns: { other_nullable: 'text' },
      }),
    ]);
    await postgres(v1, harness.sqlClient, {
      skipAdvisoryLock: true,
    }).reconcile();
    await harness.sqlClient.run(
      sql`INSERT INTO entries (id, other_nullable) VALUES (${'a'}, ${null}), (${'b'}, ${null})`
    );

    const recording = createRecordingPostgresClient(
      harness.sqlClient.dbScope,
      harness.sqlClient
    );
    const v2 = registerTables([
      defineTable({
        domain: 'entries',
        name: 'entries',
        columns: {
          other_nullable: 'text',
          copied: { type: 'text', backfill: { from: 'other_nullable' } },
        },
      }),
    ]);
    await postgres(v2, recording, {
      skipAdvisoryLock: true,
      alreadyInTransaction: true,
    }).reconcile();

    const rows = await harness.sqlClient.query<{ copied: string | null }>(
      sql`SELECT copied FROM entries ORDER BY id`
    );
    expect(rows).toEqual([{ copied: null }, { copied: null }]);
    expect(countUpdateRuns(recording)).toBe(1);
  } finally {
    await harness.close();
  }
}

describe('postgres batched backfill', () => {
  test(
    'backfills every matching row in more than one UPDATE',
    backfillsEveryMatchingRow,
    60_000
  );

  test(
    'NULL-yielding backfill terminates and leaves the target NULL',
    nullYieldingBackfillTerminates
  );
});
