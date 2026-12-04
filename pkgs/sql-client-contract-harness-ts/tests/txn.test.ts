import { describe, expect, test } from 'bun:test';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { assertProperty } from '@pkgs/property-shared-ts/assert-property';
import fc from 'fast-check';
import { forEachBackendSample } from './for-each-backend';
import {
  arbRowForTable,
  type RowValues,
  renderCreateTable,
  renderInsert,
  renderSelectAll,
} from './program';
import { ALWAYS_FACTORIES } from './registry';
import {
  arbLogicalSchema,
  type LogicalSchema,
  type LogicalTable,
} from './schema';
import { assertWireSafeRows } from './wire-safety';

const arbSchemaWithRows = () =>
  arbLogicalSchema().chain((schema) => {
    const table = present(schema.tables[0], 'schema.tables[0]');
    return fc
      .tuple(arbRowForTable(table), arbRowForTable(table))
      .map(([keep, rolled]) => ({ schema, table, keep, rolled }));
  });

type TxnCase = {
  readonly schema: LogicalSchema;
  readonly table: LogicalTable;
  readonly keep: RowValues;
  readonly rolled: RowValues;
};

async function checkRollbackAndCommit({
  schema,
  table,
  keep,
  rolled,
}: TxnCase): Promise<void> {
  await forEachBackendSample(ALWAYS_FACTORIES, schema, async (backend) => {
    await backend.client.run(renderCreateTable(backend.dialect, table));
    await backend.client.run(renderInsert(table, keep));
    try {
      await backend.client.transaction(async (tx) => {
        await tx.run(renderInsert(table, rolled));
        throw new Error('rollback');
      });
    } catch (err: unknown) {
      if (!(err instanceof Error) || err.message !== 'rollback') {
        throw err;
      }
    }
    const afterRollback = await backend.client.query(renderSelectAll(table));
    assertWireSafeRows(afterRollback, `${backend.name}:rollback`);
    expect(afterRollback.length).toBe(1);
    expect(String(afterRollback[0]?.['id'])).toBe(String(keep['id']));

    await backend.client.transaction(async (tx) => {
      await tx.run(renderInsert(table, rolled));
    });
    const afterCommit = await backend.client.query(renderSelectAll(table));
    assertWireSafeRows(afterCommit, `${backend.name}:commit`);
    expect(afterCommit.length).toBe(2);
  });
}

describe('txn.pbt', () => {
  test('rollback restores prior dump; commit is visible', async () => {
    await assertProperty(
      'transaction rollback/commit',
      fc.asyncProperty(arbSchemaWithRows(), checkRollbackAndCommit),
      { numRuns: 15 }
    );
  }, 180_000);
});
