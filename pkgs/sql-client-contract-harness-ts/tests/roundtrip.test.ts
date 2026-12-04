import { describe, expect, test } from 'bun:test';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { assertProperty } from '@pkgs/property-shared-ts/assert-property';
import fc from 'fast-check';
import { canonicalizeRows, stableJson } from './canonical-dump';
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

const arbSchemaAndRow = () =>
  arbLogicalSchema().chain((schema) => {
    const table = present(schema.tables[0], 'schema.tables[0]');
    return arbRowForTable(table).map((row) => ({ schema, table, row }));
  });

type RoundtripCase = {
  readonly schema: LogicalSchema;
  readonly table: LogicalTable;
  readonly row: RowValues;
};

async function checkRoundtrip({
  schema,
  table,
  row,
}: RoundtripCase): Promise<void> {
  await forEachBackendSample(ALWAYS_FACTORIES, schema, async (backend) => {
    await backend.client.run(renderCreateTable(backend.dialect, table));
    await backend.client.run(renderInsert(table, row));
    const rows = await backend.client.query(renderSelectAll(table));
    assertWireSafeRows(rows, `${backend.name}:roundtrip`);
    expect(rows.length).toBe(1);
    const got = canonicalizeRows(rows, table.columns);
    const expected = canonicalizeRows([row], table.columns);
    expect(stableJson(got)).toBe(stableJson(expected));
  });
}

describe('roundtrip.pbt', () => {
  test('insert then select matches canonical dump of bound row', async () => {
    await assertProperty(
      'roundtrip insert/select',
      fc.asyncProperty(arbSchemaAndRow(), checkRoundtrip),
      { numRuns: 25 }
    );
  }, 180_000);
});
