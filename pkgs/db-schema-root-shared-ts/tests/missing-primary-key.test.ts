import { describe, expect, test } from 'bun:test';
import { defineTable } from '@pkgs/db-schema-root-shared-ts/define-table';
import { planClient } from '@pkgs/db-schema-root-shared-ts/plan-client';
import { planServer } from '@pkgs/db-schema-root-shared-ts/plan-server';
import type { IntrospectedTable } from '@pkgs/db-schema-root-shared-ts/types';
import { catalog, declared, table } from './planner-fixtures';

function withoutId(existing: IntrospectedTable): IntrospectedTable {
  return {
    name: existing.name,
    columns: existing.columns.filter((c) => c.name !== 'id'),
  };
}

const schema = declared([
  defineTable({ domain: 'alpha', name: 'alpha', columns: { a: 'text' } }),
]);

describe('an existing table without its primary key column', () => {
  // regression: missing-id-never-converges
  test('the server planner reports drift instead of adding a nullable id', () => {
    const existing = catalog({
      tables: [
        withoutId(table('alpha', 'postgres', [{ name: 'a', type: 'text' }])),
      ],
    });
    const result = planServer(schema, existing);
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected drift');
    expect(result.drift).toContainEqual({
      path: 'alpha.id',
      message: expect.stringContaining('primary key column is missing'),
    });
  });

  test('the client planner reports drift instead of adding a nullable id', () => {
    const existing = catalog({
      tables: [
        withoutId(table('alpha', 'sqlite', [{ name: 'a', type: 'text' }])),
      ],
    });
    const result = planClient(schema, existing);
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected drift');
    expect(result.drift).toContainEqual({
      path: 'alpha.id',
      message: expect.stringContaining('primary key column is missing'),
    });
  });
});
