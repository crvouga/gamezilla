import { describe, expect, test } from 'bun:test';
import {
  emitServerOperation,
  FORBIDDEN_SERVER_DDL,
} from '@pkgs/db-schema-postgres-shared-ts/emit';
import {
  asSchemaIdent,
  fingerprintForIndexDef,
} from '@pkgs/db-schema-root-shared-ts/index-fingerprint';
import type { ServerOperation } from '@pkgs/db-schema-root-shared-ts/operations';
import { SERVER_OPERATION_KINDS } from '@pkgs/db-schema-root-shared-ts/operations';

const operations: readonly ServerOperation[] = [
  {
    kind: 'create_table',
    table: asSchemaIdent('notes'),
    columns: [
      { name: asSchemaIdent('id'), type: 'uuid', isPrimaryKey: true },
      { name: asSchemaIdent('body'), type: 'text', isPrimaryKey: false },
      {
        name: asSchemaIdent('rating'),
        type: 'integer',
        isPrimaryKey: false,
        physicalPostgres: 'int4',
      },
    ],
  },
  {
    kind: 'add_column',
    table: asSchemaIdent('notes'),
    column: asSchemaIdent('detail'),
    type: 'text',
  },
  {
    kind: 'add_column',
    table: asSchemaIdent('notes'),
    column: asSchemaIdent('score'),
    type: 'numeric',
    physicalPostgres: 'numeric',
  },
  {
    kind: 'backfill',
    table: asSchemaIdent('notes'),
    column: asSchemaIdent('detail'),
    expression: {
      kind: 'call',
      fn: 'coalesce',
      args: [
        { kind: 'column', name: 'body' },
        { kind: 'text', value: "it's" },
      ],
    },
  },
  {
    kind: 'create_index',
    name: fingerprintForIndexDef(['notes', 'body'], false),
    table: asSchemaIdent('notes'),
    columns: [asSchemaIdent('body')],
  },
  {
    kind: 'create_unique_index',
    name: fingerprintForIndexDef(['notes', 'detail'], true),
    table: asSchemaIdent('notes'),
    columns: [asSchemaIdent('detail')],
  },
  {
    kind: 'drop_invalid_index',
    name: fingerprintForIndexDef(['notes', 'legacy'], false),
  },
  {
    kind: 'drop_not_null',
    table: asSchemaIdent('notes'),
    column: asSchemaIdent('body'),
  },
  {
    kind: 'widen_integer',
    table: asSchemaIdent('notes'),
    column: asSchemaIdent('rating'),
  },
  {
    kind: 'drop_default',
    table: asSchemaIdent('notes'),
    column: asSchemaIdent('created_at'),
  },
];

function assertIndexDdlSwitchesWithForm(): void {
  const create = operations.find((op) => op.kind === 'create_index');
  const drop = operations.find((op) => op.kind === 'drop_invalid_index');
  expect(create).toBeDefined();
  expect(drop).toBeDefined();
  if (create === undefined || drop === undefined) return;

  expect(emitServerOperation(create).sql).toMatch(
    /CREATE (UNIQUE )?INDEX CONCURRENTLY/i
  );
  expect(emitServerOperation(create, { concurrently: false }).sql).not.toMatch(
    /CONCURRENTLY/i
  );
  expect(emitServerOperation(drop).sql).toMatch(/DROP INDEX CONCURRENTLY/i);
  expect(emitServerOperation(drop, { concurrently: false }).sql).not.toMatch(
    /CONCURRENTLY/i
  );
}

describe('postgres server emit safety', () => {
  test('covers every ServerOperation variant', () => {
    const kinds = [...new Set(operations.map((op) => op.kind))].sort();
    expect(kinds).toEqual([...SERVER_OPERATION_KINDS].sort());
  });

  test('never emits forbidden destructive DDL (concurrent and plain)', () => {
    for (const op of operations) {
      expect(emitServerOperation(op).sql).not.toMatch(FORBIDDEN_SERVER_DDL);
      expect(emitServerOperation(op, { concurrently: false }).sql).not.toMatch(
        FORBIDDEN_SERVER_DDL
      );
    }
  });

  test('index DDL switches CONCURRENTLY with the form', () => {
    assertIndexDdlSwitchesWithForm();
  });

  test('a unique index is never built concurrently or idempotently', () => {
    const unique = operations.find((op) => op.kind === 'create_unique_index');
    if (unique === undefined) throw new Error('expected a unique index');
    expect(emitServerOperation(unique).sql).toBe(
      emitServerOperation(unique, { concurrently: false }).sql
    );
    expect(emitServerOperation(unique).sql).not.toMatch(
      /CONCURRENTLY|IF NOT EXISTS/i
    );
  });

  test('table and column DDL carries no IF NOT EXISTS that could mask drift', () => {
    for (const op of operations) {
      if (op.kind !== 'create_table' && op.kind !== 'add_column') continue;
      expect(emitServerOperation(op).sql).not.toMatch(/IF NOT EXISTS/i);
    }
  });

  test('a backfill prints from the closed expression, quoting text safely', () => {
    const backfill = operations.find((op) => op.kind === 'backfill');
    if (backfill === undefined) throw new Error('expected a backfill');
    expect(emitServerOperation(backfill).sql).toContain(
      `coalesce("body", 'it''s')`
    );
  });

  test('a physical type outside the allowlist cannot reach DDL', () => {
    expect(() =>
      emitServerOperation({
        kind: 'add_column',
        table: asSchemaIdent('notes'),
        column: asSchemaIdent('detail'),
        type: 'text',
        physicalPostgres: 'text); DROP TABLE notes; --',
      })
    ).toThrow('not allowlisted');
  });
});

test('partial indexes emit structured WHERE ... IS NULL predicates safely', () => {
  const partial: ServerOperation = {
    kind: 'create_index',
    name: fingerprintForIndexDef(['notes', 'body'], false),
    table: asSchemaIdent('notes'),
    columns: [asSchemaIdent('body')],
    whereNull: [asSchemaIdent('deleted_at'), asSchemaIdent('archived_at')],
  };
  const concurrentSql = emitServerOperation(partial).sql;
  expect(concurrentSql).toContain(
    'WHERE deleted_at IS NULL AND archived_at IS NULL'
  );
  expect(concurrentSql).not.toMatch(FORBIDDEN_SERVER_DDL);
  expect(emitServerOperation(partial, { concurrently: false }).sql).toContain(
    'WHERE deleted_at IS NULL AND archived_at IS NULL'
  );
});
