import { describe, expect, test } from 'bun:test';
import { defineTable } from '@pkgs/db-schema-root-shared-ts/define-table';
import { planClient } from '@pkgs/db-schema-root-shared-ts/plan-client';
import { planServer } from '@pkgs/db-schema-root-shared-ts/plan-server';
import { catalog, declared, table } from './planner-fixtures';

describe('planServer — lossless repairs', () => {
  test('an int4 integer widens to bigint instead of failing', () => {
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
          { name: 'rating', type: 'integer', physical: 'int4' },
        ]),
      ],
    });
    const plan = planServer(schema, existing, { operations: 'table' });
    if (!plan.ok) throw new Error('expected a repair plan');
    expect(plan.operations.some((op) => op.kind === 'widen_integer')).toBe(
      true
    );
  });

  test('a NOT NULL non-PK column drops NOT NULL on postgres', () => {
    const schema = declared([
      defineTable({
        domain: 'alpha',
        name: 'alpha',
        columns: { body: 'text' },
      }),
    ]);
    const existing = catalog({
      tables: [
        table('alpha', 'postgres', [
          { name: 'body', type: 'text', nullable: false },
        ]),
      ],
    });
    const plan = planServer(schema, existing, { operations: 'table' });
    if (!plan.ok) throw new Error('expected a repair plan');
    expect(plan.operations.some((op) => op.kind === 'drop_not_null')).toBe(
      true
    );
  });
});

describe('planServer — lossless repairs', () => {
  test('sqlite still rejects a NOT NULL non-PK column', () => {
    const schema = declared([
      defineTable({
        domain: 'alpha',
        name: 'alpha',
        columns: { body: 'text' },
      }),
    ]);
    const existing = catalog({
      tables: [
        table('alpha', 'sqlite', [
          { name: 'body', type: 'text', nullable: false },
        ]),
      ],
    });
    const plan = planClient(schema, existing);
    expect(plan.ok).toBe(false);
  });

  test('a managed column default is dropped', () => {
    const schema = declared([
      defineTable({
        domain: 'alpha',
        name: 'alpha',
        columns: { body: 'text' },
      }),
    ]);
    const base = table('alpha', 'postgres', [{ name: 'body', type: 'text' }]);
    const existing = catalog({
      tables: [
        {
          ...base,
          columns: base.columns.map((column) =>
            column.name === 'created_at'
              ? { ...column, columnDefault: 'now()' }
              : column
          ),
        },
      ],
    });
    const plan = planServer(schema, existing, { operations: 'table' });
    if (!plan.ok) throw new Error('expected a repair plan');
    expect(
      plan.operations.some(
        (op) => op.kind === 'drop_default' && String(op.column) === 'created_at'
      )
    ).toBe(true);
  });
});
