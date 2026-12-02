import { describe, expect, test } from 'bun:test';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { classifyDelta } from '@pkgs/db-schema-root-shared-ts/compatibility';
import { defineTable } from '@pkgs/db-schema-root-shared-ts/define-table';
import {
  POSTGRES_CAPS,
  SQLITE_CAPS,
} from '@pkgs/db-schema-root-shared-ts/dialect-caps';
import type {
  ClientOperation,
  ServerOperation,
} from '@pkgs/db-schema-root-shared-ts/operations';
import { planClient } from '@pkgs/db-schema-root-shared-ts/plan-client';
import { planServer } from '@pkgs/db-schema-root-shared-ts/plan-server';
import { registerTables } from '@pkgs/db-schema-root-shared-ts/register-tables';
import type {
  ColumnType,
  IntrospectedCatalog,
  IntrospectedColumn,
  IntrospectedTable,
  ReadonlyDeclaredSchema,
} from '@pkgs/db-schema-root-shared-ts/types';

type Dialect = 'postgres' | 'sqlite';

const PG_PHYSICAL: Record<ColumnType, string> = {
  uuid: 'uuid',
  text: 'text',
  integer: 'bigint',
  boolean: 'boolean',
  timestamp: 'timestamptz',
  json: 'jsonb',
  real: 'double precision',
  blob: 'bytea',
  numeric: 'numeric',
  date: 'date',
};

const SQLITE_PHYSICAL: Record<ColumnType, string> = {
  uuid: 'TEXT',
  text: 'TEXT',
  integer: 'INTEGER',
  boolean: 'INTEGER',
  timestamp: 'TEXT',
  json: 'TEXT',
  real: 'REAL',
  blob: 'BLOB',
  numeric: 'TEXT',
  date: 'TEXT',
};

const MANAGED = [
  { name: 'id', type: 'text', pk: true },
  { name: 'created_at', type: 'timestamp', pk: false },
  { name: 'updated_at', type: 'timestamp', pk: false },
  { name: 'deleted_at', type: 'timestamp', pk: false },
] as const satisfies readonly {
  name: string;
  type: ColumnType;
  pk: boolean;
}[];

type ColumnInput = {
  readonly name: string;
  readonly type: ColumnType;
  readonly physical?: string;
  readonly nullable?: boolean;
  readonly pk?: boolean;
};

function table(
  name: string,
  dialect: Dialect,
  columns: readonly ColumnInput[]
): IntrospectedTable {
  const physicalOf = dialect === 'postgres' ? PG_PHYSICAL : SQLITE_PHYSICAL;
  const introspected: IntrospectedColumn[] = [];
  for (const managed of MANAGED) {
    introspected.push({
      name: managed.name,
      type: managed.type,
      physical: physicalOf[managed.type],
      nullable: !managed.pk,
      isPrimaryKey: managed.pk,
    });
  }
  for (const column of columns) {
    introspected.push({
      name: column.name,
      type: column.type,
      physical: column.physical ?? physicalOf[column.type],
      nullable: column.nullable ?? !(column.pk ?? false),
      isPrimaryKey: column.pk ?? false,
    });
  }
  return { name, columns: introspected };
}

function catalog(input: {
  readonly tables?: readonly IntrospectedTable[];
  readonly allTableNames?: readonly string[];
}): IntrospectedCatalog {
  const tables = new Map<string, IntrospectedTable>();
  for (const entry of input.tables ?? []) tables.set(entry.name, entry);
  return {
    tables,
    indexes: [],
    allTableNames: new Set(input.allTableNames ?? [...tables.keys()]),
  };
}

function declared(
  tables: Parameters<typeof registerTables>[0]
): ReadonlyDeclaredSchema {
  return registerTables(tables)._declared;
}

function addedColumns(
  ops: readonly (ClientOperation | ServerOperation)[]
): string[] {
  return ops.flatMap((op) =>
    op.kind === 'add_column' ? [String(op.column)] : []
  );
}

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
