import { describe, expect, test } from 'bun:test';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { classifyDelta } from '@pkgs/db-schema-root-shared-ts/compatibility';
import { defineTable } from '@pkgs/db-schema-root-shared-ts/define-table';
import { SQLITE_CAPS } from '@pkgs/db-schema-root-shared-ts/dialect-caps';
import { planClient } from '@pkgs/db-schema-root-shared-ts/plan-client';
import { planServer } from '@pkgs/db-schema-root-shared-ts/plan-server';
import { addedColumns, catalog, declared, table } from './planner-fixtures';

describe('planClient — fresh create and additive columns', () => {
  test('a fresh empty catalog creates the table, managed implicits first, id as PK', () => {
    const schema = declared([
      defineTable({ domain: 'alpha', name: 'alpha', columns: { a: 'text' } }),
    ]);
    const expectedOrder = ['id', 'created_at', 'updated_at', 'deleted_at', 'a'];

    const client = planClient(schema, catalog({}));
    if (!client.ok) throw new Error('expected client plan to succeed');
    expect(client.operations.map((op) => op.kind)).toEqual(['create_table']);
    const clientCreate = client.operations[0];
    if (clientCreate?.kind !== 'create_table') {
      throw new Error('expected create_table');
    }
    expect(clientCreate.columns.map((c) => String(c.name))).toEqual(
      expectedOrder
    );
    expect(
      present(clientCreate.columns[0], 'clientCreate.columns[0]').isPrimaryKey
    ).toBe(true);
    expect(clientCreate.columns.slice(1).every((c) => !c.isPrimaryKey)).toBe(
      true
    );

    const server = planServer(schema, catalog({}));
    if (!server.ok) throw new Error('expected server plan to succeed');
    const serverCreate = server.operations[0];
    if (serverCreate?.kind !== 'create_table') {
      throw new Error('expected create_table');
    }
    expect(serverCreate.columns.map((c) => String(c.name))).toEqual(
      expectedOrder
    );
    expect(
      present(serverCreate.columns[0], 'serverCreate.columns[0]').isPrimaryKey
    ).toBe(true);
  });
});

describe('planClient — fresh create and additive columns', () => {
  test('additive columns emit add_column plus a backfill for a lifecycle source', () => {
    const schema = declared([
      defineTable({
        domain: 'alpha',
        name: 'alpha',
        columns: {
          a: 'text',
          b: 'text',
          c: { type: 'text', renamedFrom: 'old_c' },
        },
        retiredColumns: [{ name: 'old_c', type: 'text', note: 'legacy c' }],
      }),
    ]);
    const existing = catalog({
      tables: [
        table('alpha', 'sqlite', [
          { name: 'a', type: 'text' },
          { name: 'old_c', type: 'text' },
        ]),
      ],
    });

    const result = planClient(schema, existing);
    if (!result.ok) throw new Error('expected client plan to succeed');
    expect(addedColumns(result.operations)).toEqual(['b', 'c']);

    const backfills = result.operations.filter((op) => op.kind === 'backfill');
    expect(backfills).toHaveLength(1);
    const backfill = backfills[0];
    if (backfill?.kind !== 'backfill') throw new Error('expected backfill');
    expect(String(backfill.column)).toBe('c');
    expect(backfill.expression).toEqual({ kind: 'column', name: 'old_c' });
  });
});

describe('planClient — tolerant cache behaviour', () => {
  test('an undeclared local column is preserved, never drift', () => {
    const schema = declared([
      defineTable({ domain: 'alpha', name: 'alpha', columns: { a: 'text' } }),
    ]);
    const existing = catalog({
      tables: [
        table('alpha', 'sqlite', [
          { name: 'a', type: 'text' },
          { name: 'mystery', type: 'text' },
        ]),
      ],
    });

    const result = planClient(schema, existing);
    expect(result.ok).toBe(true);

    const classified = classifyDelta({
      declared: schema,
      catalog: existing,
      caps: SQLITE_CAPS,
      mode: 'sqlite',
    });
    expect(classified.drift).toEqual([]);
    expect(classified.preservedExtras).toEqual([
      { table: 'alpha', column: 'mystery' },
    ]);
  });
});

describe('planClient — tolerant cache behaviour', () => {
  test('a tombstoned column present locally is kept with its data', () => {
    const schema = declared([
      defineTable({
        domain: 'alpha',
        name: 'alpha',
        columns: { a: 'text' },
        retiredColumns: [
          { name: 'gone', type: 'text', note: 'old clients read gone' },
        ],
      }),
    ]);
    const existing = catalog({
      tables: [
        table('alpha', 'sqlite', [
          { name: 'a', type: 'text' },
          { name: 'gone', type: 'text' },
          { name: 'mystery', type: 'integer' },
        ]),
      ],
    });

    const result = planClient(schema, existing);
    if (!result.ok) throw new Error('expected client plan to succeed');
    expect(result.operations).toEqual([]);
  });

  test('undeclared tables are never dropped', () => {
    const schema = declared([
      defineTable({ domain: 'alpha', name: 'alpha', columns: { a: 'text' } }),
    ]);
    const existing = catalog({
      tables: [table('alpha', 'sqlite', [{ name: 'a', type: 'text' }])],
      allTableNames: ['alpha', 'orphan'],
    });

    const result = planClient(schema, existing);
    if (!result.ok) throw new Error('expected client plan to succeed');
    expect(result.operations).toEqual([]);
  });
});
