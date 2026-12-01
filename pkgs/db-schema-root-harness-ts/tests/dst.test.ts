import { describe, expect, test } from 'bun:test';
import { reconcileWorld } from '@pkgs/db-schema-root-harness-ts/reconcile-world';

describe('production reconcilers under deterministic simulation', () => {
  test('postgres and sqlite hold every safety property across faults, rollbacks and mixed versions', async () => {
    for (const engine of ['postgres', 'sqlite'] as const) {
      const report = await reconcileWorld.explore({
        seed: 20260101,
        episodes: 6,
        steps: 24,
        args: {
          engine,
          mutations: [
            { kind: 'addColumn', table: 0, type: 'integer', backfilled: true },
            { kind: 'addTable', unique: true },
            { kind: 'retireColumn', table: 0, column: 0 },
            { kind: 'addIndex', table: 1, column: 0 },
            { kind: 'addColumn', table: 1, type: 'text', backfilled: false },
          ],
        },
      });
      expect({ engine, failures: report.failures }).toEqual({
        engine,
        failures: [],
      });
    }
  }, 120_000);
});
