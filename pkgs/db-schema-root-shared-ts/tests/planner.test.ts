import { describe, expect, test } from 'bun:test';
import { defineSchema } from '@pkgs/db-schema-root-shared-ts/define-schema';
import { defineTable } from '@pkgs/db-schema-root-shared-ts/define-table';
import { asSchemaIdent } from '@pkgs/db-schema-root-shared-ts/index-fingerprint';
import { planClient } from '@pkgs/db-schema-root-shared-ts/plan-client';
import { planServer } from '@pkgs/db-schema-root-shared-ts/plan-server';
import { addedColumns, catalog, declared, table } from './planner-fixtures';

describe('planClient — a rename whose source column never existed', () => {
  test('copies nothing instead of reading an absent column', () => {
    // regression: db-schema-backfill-reads-absent-source-column
    const schema = declared([
      defineTable({
        domain: 'alpha',
        name: 'alpha',
        columns: { c: { type: 'text', renamedFrom: 'old_c' } },
        retiredColumns: [{ name: 'old_c', type: 'text', note: 'legacy c' }],
      }),
    ]);
    const existing = catalog({
      tables: [table('alpha', 'sqlite', [])],
    });

    const result = planClient(schema, existing);
    if (!result.ok) throw new Error('expected client plan to succeed');
    expect(addedColumns(result.operations)).toEqual(['c']);
    expect(result.operations.some((op) => op.kind === 'backfill')).toBe(false);
  });
});

describe('planServer — fail-closed drift on extra and retired columns', () => {
  test('a unique index is created only together with its new table', () => {
    // regression: db-schema-unique-index-on-existing-table
    const schema = declared([
      defineTable({
        domain: 'alpha',
        name: 'alpha',
        columns: { a: 'text' },
        uniqueIndexes: ['a'],
      }),
    ]);

    const fresh = planServer(schema, catalog({}));
    if (!fresh.ok) throw new Error('expected a plan');
    expect(fresh.operations.map((op) => op.kind)).toEqual([
      'create_table',
      'create_unique_index',
    ]);

    const populated = planServer(
      schema,
      catalog({
        tables: [table('alpha', 'postgres', [{ name: 'a', type: 'text' }])],
      })
    );
    expect(populated.ok).toBe(false);
    if (populated.ok) throw new Error('expected drift');
    expect(populated.drift[0]?.message).toContain('only be introduced');
  });
});

test('partial indexes plan on both server and client and reject prefix duplicates', () => {
  const schema = declared([
    defineTable({
      domain: 'alpha',
      name: 'alpha',
      columns: { ended_at: 'timestamp', score: 'integer' },
      partialIndexes: [
        { columns: ['updated_at'], whereNull: ['ended_at', 'deleted_at'] },
      ],
    }),
  ]);
  const expectedWhere = [
    asSchemaIdent('deleted_at'),
    asSchemaIdent('ended_at'),
  ];

  const serverPlan = planServer(schema, catalog({}));
  if (!serverPlan.ok) throw new Error('expected server plan');
  const serverIx = serverPlan.operations.find(
    (op) => op.kind === 'create_index'
  );
  expect(serverIx?.kind).toBe('create_index');
  if (serverIx?.kind === 'create_index') {
    expect(serverIx.whereNull).toEqual(expectedWhere);
  }

  const clientPlan = planClient(schema, catalog({}));
  if (!clientPlan.ok) throw new Error('expected client plan');
  const clientIx = clientPlan.operations.find(
    (op) => op.kind === 'create_index'
  );
  expect(clientIx?.kind).toBe('create_index');
  if (clientIx?.kind === 'create_index') {
    expect(clientIx.whereNull).toEqual(expectedWhere);
  }

  expect(() =>
    defineTable({
      domain: 'alpha',
      name: 'alpha',
      columns: { a: 'text', b: 'text', ended_at: 'timestamp' },
      partialIndexes: [
        { columns: ['a'], whereNull: ['deleted_at', 'ended_at'] },
        { columns: ['a', 'b'], whereNull: ['ended_at', 'deleted_at'] },
      ],
    })
  ).toThrow('prefix-covered');

  expect(() =>
    defineSchema({
      tables: {
        alpha: { a: 'text', b: 'text' },
      },
      indexes: [
        ['alpha', 'a'],
        ['alpha', 'a', 'b'],
      ],
    })
  ).toThrow('prefix-covered');
});
