import { describe, expect, test } from 'bun:test';
import { classifyDelta } from '@pkgs/db-schema-root-shared-ts/compatibility';
import { defineTable } from '@pkgs/db-schema-root-shared-ts/define-table';
import { POSTGRES_CAPS } from '@pkgs/db-schema-root-shared-ts/dialect-caps';
import { planServer } from '@pkgs/db-schema-root-shared-ts/plan-server';
import { addedColumns, catalog, declared, table } from './planner-fixtures';

describe('planServer — fail-closed drift on extra and retired columns', () => {
  test('an undeclared catalog column without a tombstone is drift', () => {
    const schema = declared([
      defineTable({ domain: 'alpha', name: 'alpha', columns: { a: 'text' } }),
    ]);
    const existing = catalog({
      tables: [
        table('alpha', 'postgres', [
          { name: 'a', type: 'text' },
          { name: 'legacy', type: 'text' },
        ]),
      ],
    });

    const result = planServer(schema, existing);
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected drift');
    expect(result.drift.some((d) => d.path === 'alpha.legacy')).toBe(true);
    expect(result.drift.some((d) => d.message.includes('not declared'))).toBe(
      true
    );
  });
});

describe('planServer — fail-closed drift on extra and retired columns', () => {
  test('a tombstone whose column changed shape is drift', () => {
    const schema = declared([
      defineTable({
        domain: 'alpha',
        name: 'alpha',
        columns: { a: 'text' },
        retiredColumns: [
          { name: 'legacy', type: 'text', note: 'old clients read legacy' },
        ],
      }),
    ]);
    const existing = catalog({
      tables: [
        table('alpha', 'postgres', [
          { name: 'a', type: 'text' },
          { name: 'legacy', type: 'integer', physical: 'bigint' },
        ]),
      ],
    });

    const result = planServer(schema, existing);
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected drift');
    expect(
      result.drift.some(
        (d) =>
          d.path === 'alpha.legacy' &&
          d.message.includes('retired column changed shape')
      )
    ).toBe(true);
  });
});

describe('planServer — fail-closed drift on extra and retired columns', () => {
  test('a tombstone absent from the catalog is materialized, not drift', () => {
    const schema = declared([
      defineTable({
        domain: 'alpha',
        name: 'alpha',
        columns: { a: 'text' },
        retiredColumns: [
          { name: 'legacy', type: 'text', note: 'old clients read legacy' },
        ],
      }),
    ]);
    const existing = catalog({
      tables: [table('alpha', 'postgres', [{ name: 'a', type: 'text' }])],
    });

    const result = planServer(schema, existing);
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected a plan');
    expect(result.operations).toContainEqual(
      expect.objectContaining({
        kind: 'add_column',
        table: 'alpha',
        column: 'legacy',
        type: 'text',
      })
    );
  });
});

describe('planServer — fail-closed drift on extra and retired columns', () => {
  test('operations filter splits table DDL from index DDL', () => {
    const schema = declared([
      defineTable({
        domain: 'alpha',
        name: 'alpha',
        columns: { a: 'text', b: 'text', c: 'text' },
        indexes: ['a', 'b'],
      }),
    ]);
    const existing = catalog({
      tables: [
        table('alpha', 'postgres', [
          { name: 'a', type: 'text' },
          { name: 'b', type: 'text' },
        ]),
      ],
    });

    const tablePlan = planServer(schema, existing, { operations: 'table' });
    if (!tablePlan.ok) throw new Error('expected table plan to succeed');
    expect(tablePlan.operations.map((op) => op.kind)).toEqual(['add_column']);
    expect(addedColumns(tablePlan.operations)).toEqual(['c']);

    const indexPlan = planServer(schema, existing, { operations: 'index' });
    if (!indexPlan.ok) throw new Error('expected index plan to succeed');
    expect(indexPlan.operations.map((op) => op.kind)).toEqual([
      'create_index',
      'create_index',
    ]);

    const allPlan = planServer(schema, existing);
    if (!allPlan.ok) throw new Error('expected full plan to succeed');
    expect(addedColumns(allPlan.operations)).toEqual(['c']);
    expect(
      allPlan.operations.filter((op) => op.kind === 'create_index')
    ).toHaveLength(2);
  });
});

describe('drift messages name the physical types that were compared', () => {
  test('a declared integer stored as text says bigint vs text, not integer twice', () => {
    const schema = declared([
      defineTable({
        domain: 'alpha',
        name: 'alpha',
        columns: { rating: 'integer' },
      }),
    ]);
    const existing = catalog({
      tables: [
        table('alpha', 'postgres', [
          { name: 'rating', type: 'text', physical: 'text' },
        ]),
      ],
    });

    const classified = classifyDelta({
      declared: schema,
      catalog: existing,
      caps: POSTGRES_CAPS,
      mode: 'postgres',
    });

    const drift = classified.drift.find((d) => d.path === 'alpha.rating');
    expect(drift?.message).toContain('(bigint)');
    expect(drift?.message).toContain('(text)');
  });
});
