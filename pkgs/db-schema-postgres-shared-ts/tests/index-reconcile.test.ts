import { describe, expect, test } from 'bun:test';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { defineTable } from '@pkgs/db-schema-root-shared-ts/define-table';
import {
  fingerprintForIndexDef,
  indexFingerprintName,
} from '@pkgs/db-schema-root-shared-ts/index-fingerprint';
import { planServer } from '@pkgs/db-schema-root-shared-ts/plan-server';
import { registerTables } from '@pkgs/db-schema-root-shared-ts/register-tables';
import type {
  IntrospectedCatalog,
  IntrospectedTable,
} from '@pkgs/db-schema-root-shared-ts/types';

const notesTable: IntrospectedTable = {
  name: 'notes',
  columns: [
    ['id', 'text'],
    ['created_at', 'timestamptz'],
    ['updated_at', 'timestamptz'],
    ['deleted_at', 'timestamptz'],
    ['body', 'text'],
    ['slug', 'text'],
  ].map(([name, physical]) => ({
    name: present(name, 'name'),
    type: physical === 'timestamptz' ? 'timestamp' : 'text',
    physical: present(physical, 'physical'),
    nullable: name !== 'id',
    isPrimaryKey: name === 'id',
  })),
};

function declaredNotes() {
  return registerTables([
    defineTable({
      domain: 'notes',
      name: 'notes',
      columns: { body: 'text', slug: 'text' },
      indexes: ['body'],
    }),
  ])._declared;
}

describe('postgres index-only planner', () => {
  test('creates what is missing, rebuilds an invalid build, and never drops a valid index', () => {
    const declaredIndex = fingerprintForIndexDef(['notes', 'body'], false);
    const retainedIndex = indexFingerprintName('notes', ['slug'], false);
    const catalog: IntrospectedCatalog = {
      tables: new Map([['notes', notesTable]]),
      indexes: [
        { name: retainedIndex, table: 'notes', columns: ['slug'] },
        {
          name: declaredIndex,
          table: 'notes',
          columns: ['body'],
          invalid: true,
        },
      ],
      allTableNames: new Set(['notes']),
    };

    const plan = planServer(declaredNotes(), catalog, { operations: 'index' });
    if (!plan.ok) throw new Error('expected an index plan');
    expect(
      plan.operations.map((o) => `${o.kind}:${'name' in o ? o.name : ''}`)
    ).toEqual([
      `drop_invalid_index:${declaredIndex}`,
      `create_index:${declaredIndex}`,
    ]);
  });

  test('a valid index the running build does not declare is left alone', () => {
    // regression: db-schema-older-build-drops-newer-index
    const newerBuildIndex = indexFingerprintName('notes', ['slug'], false);
    const catalog: IntrospectedCatalog = {
      tables: new Map([['notes', notesTable]]),
      indexes: [
        {
          name: fingerprintForIndexDef(['notes', 'body'], false),
          table: 'notes',
          columns: ['body'],
        },
        { name: newerBuildIndex, table: 'notes', columns: ['slug'] },
        {
          name: indexFingerprintName('notes', ['slug', 'body'], true),
          table: 'notes',
          columns: ['slug', 'body'],
        },
      ],
      allTableNames: new Set(['notes']),
    };

    const plan = planServer(declaredNotes(), catalog);
    if (!plan.ok) throw new Error('expected a plan');
    expect(plan.operations).toEqual([]);
  });

  test('the index phase refuses to run before the table phase', () => {
    const catalog: IntrospectedCatalog = {
      tables: new Map(),
      indexes: [],
      allTableNames: new Set(),
    };
    const plan = planServer(declaredNotes(), catalog, { operations: 'index' });
    expect(plan.ok).toBe(false);
  });
});
