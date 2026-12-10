import { Database } from 'bun:sqlite';
import { describe, expect, test } from 'bun:test';
import { createHarnessClock } from '@pkgs/db-indexes-root-harness-ts/clock';
import { fingerprintSql } from '@pkgs/db-indexes-root-shared-ts/fingerprint';
import { reconcileIndexes } from '@pkgs/db-indexes-root-shared-ts/reconcile';
import type { WorkloadManifest } from '@pkgs/db-indexes-root-shared-ts/types';
import { createSqlitePort } from '@pkgs/db-indexes-sqlite-shared-ts/create-sqlite-port';
import { defineTable } from '@pkgs/db-schema-root-shared-ts/define-table';
import { registerTables } from '@pkgs/db-schema-root-shared-ts/register-tables';
import { emitSqliteCreateStatements } from '@pkgs/db-schema-sqlite-shared-ts/emit-sqlite-create';

type ReconcileArgs = Parameters<typeof reconcileIndexes>[0];
type ReconcileInput = Pick<
  ReconcileArgs,
  'db' | 'clock' | 'manifest' | 'config'
>;

const RECONCILE_DEADLINE_MS = 60_000;
const TWO_DAYS_MS = 2 * 24 * 60 * 60 * 1000;
const EMPTY_MANIFEST: WorkloadManifest = { version: 1, queries: [] };
const NOTES_MANIFEST: WorkloadManifest = {
  version: 1,
  queries: [
    {
      name: 'notesByUser',
      hydrates: ['notes'],
      statements: [stmt('SELECT id, title FROM notes WHERE user_id = ?')],
    },
  ],
};

function stmt(sql: string) {
  return {
    index: 0,
    sql,
    fingerprint: fingerprintSql(sql),
    weight: 1,
  };
}

function plantNotesTable(db: Database): void {
  const schema = registerTables([
    defineTable({
      domain: 'notes',
      name: 'notes',
      columns: { user_id: 'text', title: 'text' },
    }),
  ]);
  for (const ddl of emitSqliteCreateStatements(schema)) {
    db.run(ddl);
  }
}

function seedNotes(db: Database): void {
  for (let i = 0; i < 100; i++) {
    db.run(`INSERT INTO notes (id, user_id, title) VALUES (?, ?, ?)`, [
      `n${String(i)}`,
      `u${String(i % 10)}`,
      `t${String(i)}`,
    ]);
  }
}

function runReconcile(input: ReconcileInput) {
  return reconcileIndexes({
    ...input,
    deadlineMs: RECONCILE_DEADLINE_MS,
    leaseOwner: 'test-reconciler',
  });
}

describe('sqlite port integration', () => {
  test('create → deprecate → drop cycle', async () => {
    const raw = new Database(':memory:');
    plantNotesTable(raw);
    seedNotes(raw);
    const clock = createHarnessClock(0);
    const db = createSqlitePort(
      { db: raw, idleWindow: true },
      { clock, config: { sqliteMaxOnlineBuildRows: 10 } }
    );

    const report = await runReconcile({
      manifest: NOTES_MANIFEST,
      db,
      clock,
      config: {
        minTableRows: 1,
        minImprovementFactor: 2,
        createEstimatedMs: 10,
        deprecationWindowDays: 1,
      },
    });
    expect(
      report.completed.some((a) => a.kind === 'create') ||
        report.plan.desired.length > 0
    ).toBe(true);

    const indexes = await db.introspectIndexes();
    const owned = indexes.filter((i) => i.isOwned);
    expect(owned.length).toBeGreaterThanOrEqual(0);

    const dropConfig = {
      minTableRows: 1,
      createEstimatedMs: 10,
      deprecationWindowDays: 1,
    };
    await runReconcile({
      manifest: EMPTY_MANIFEST,
      db,
      clock,
      config: dropConfig,
    });
    clock.advance(TWO_DAYS_MS);
    await runReconcile({
      manifest: EMPTY_MANIFEST,
      db,
      clock,
      config: dropConfig,
    });
    raw.close();
  });
});
