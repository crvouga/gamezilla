import { describe, expect, test } from 'bun:test';
import { planIndexes } from '@pkgs/db-indexes-root-shared-ts/plan';
import { reconcileIndexes } from '@pkgs/db-indexes-root-shared-ts/reconcile';
import { assertProperty } from '@pkgs/property-shared-ts/assert-property';
import fc from 'fast-check';
import { genSchemaWithManifest } from './manifest';
import { fixedClock, RecordingPort } from './recording-port';

type TableRow = { readonly name: string; readonly estimatedRows: number };

function sizedTables(tables: readonly TableRow[]): TableRow[] {
  return tables.map((t) => ({
    name: t.name,
    estimatedRows: Math.max(t.estimatedRows, 10_000),
  }));
}

function countCreates(actions: readonly { readonly kind: string }[]): number {
  return actions.filter((a) => a.kind === 'create').length;
}

describe('analyzer idempotence PBT', () => {
  test('apply creates → re-plan → empty actions', async () => {
    await assertProperty(
      'idempotence',
      fc.asyncProperty(genSchemaWithManifest, async ({ schema, manifest }) => {
        const tables = sizedTables(schema.tables);
        const clock = fixedClock(1_700_000_000_000);
        const db = new RecordingPort(
          {
            indexes: [],
            tables,
            usage: [],
            metas: [],
            defaultImprovement: 10,
          },
          { mutable: true }
        );
        await reconcileIndexes({
          leaseOwner: 'test-reconciler',
          manifest,
          db,
          clock,
          deadlineMs: 60_000,
          config: {
            minTableRows: 1,
            createEstimatedMs: 1,
            dropEstimatedMs: 1,
            metaEstimatedMs: 1,
            maxBuildsPerRun: 50,
          },
        });
        const plan = await planIndexes({
          manifest,
          db,
          clock,
          config: { minTableRows: 1 },
        });
        expect(countCreates(plan.actions)).toBe(0);
      }),
      { numRuns: 12 }
    );
  });
});
