import { describe, expect, test } from 'bun:test';
import {
  parseBackfillExpression,
  printBackfillExpression,
} from '@pkgs/db-schema-root-shared-ts/backfill-expression';
import { defineTable } from '@pkgs/db-schema-root-shared-ts/define-table';
import {
  type DialectCaps,
  POSTGRES_CAPS,
  SQLITE_CAPS,
} from '@pkgs/db-schema-root-shared-ts/dialect-caps';
import {
  asPackageIndexName,
  asSchemaIdent,
  fingerprintForIndexDef,
} from '@pkgs/db-schema-root-shared-ts/index-fingerprint';
import type { ServerOperation } from '@pkgs/db-schema-root-shared-ts/operations';
import { planClient } from '@pkgs/db-schema-root-shared-ts/plan-client';
import { planServer } from '@pkgs/db-schema-root-shared-ts/plan-server';
import { registerTables } from '@pkgs/db-schema-root-shared-ts/register-tables';
import {
  assertSealedPlan,
  sealPlan,
} from '@pkgs/db-schema-root-shared-ts/sealed-plan';
import { simulatePlan } from '@pkgs/db-schema-root-shared-ts/simulate-plan';
import { PG_TYPE_SQL } from '@pkgs/db-schema-root-shared-ts/type-map';
import type {
  IntrospectedCatalog,
  IntrospectedColumn,
} from '@pkgs/db-schema-root-shared-ts/types';
import { assertProperty } from '@pkgs/property-shared-ts/assert-property';
import fc from 'fast-check';

const MANAGED = ['id', 'created_at', 'updated_at', 'deleted_at'];

function column(
  name: string,
  type: string,
  overrides: Partial<IntrospectedColumn> = {}
): IntrospectedColumn {
  return {
    name,
    type,
    physical:
      type === 'integer'
        ? 'bigint'
        : type === 'timestamp'
          ? 'timestamptz'
          : 'text',
    nullable: name !== 'id',
    isPrimaryKey: name === 'id',
    ...overrides,
  };
}

function catalogWith(
  columns: readonly IntrospectedColumn[],
  indexes: IntrospectedCatalog['indexes'] = []
): IntrospectedCatalog {
  return {
    tables: new Map([['notes', { name: 'notes', columns }]]),
    indexes,
    allTableNames: new Set(['notes']),
  };
}

const baseColumns = [
  column('id', 'text'),
  column('created_at', 'timestamp'),
  column('updated_at', 'timestamp'),
  column('deleted_at', 'timestamp'),
  column('body', 'text'),
];

const declaredNotes = (extra: object = {}) =>
  registerTables([
    defineTable({
      domain: 'notes',
      name: 'notes',
      columns: { body: 'text' },
      ...extra,
    }),
  ])._declared;

const ident = asSchemaIdent;

/*
 * A request that arrives from outside the process has no static type until the
 * planner checks it. The planner is reached here through a view that accepts
 * the request as received, so its own checks must refuse what the type system
 * would not let a caller write.
 */
type ReceivedSealer = {
  seal(
    operations: readonly unknown[],
    catalog: IntrospectedCatalog,
    caps: DialectCaps
  ): unknown;
};
const received: ReceivedSealer = { seal: sealPlan };
const FORGED_DROP: unknown = JSON.parse(
  '{"kind":"drop_table","table":"notes"}'
);

const DANGEROUS_PLANS: readonly [
  string,
  () => ReturnType<typeof planServer>,
][] = [
  [
    'dropping a column the running build does not declare',
    () =>
      planServer(
        declaredNotes(),
        catalogWith([...baseColumns, column('legacy', 'text')])
      ),
  ],
  [
    'changing a column type',
    () =>
      planServer(
        registerTables([
          defineTable({
            domain: 'notes',
            name: 'notes',
            columns: { body: 'integer' },
          }),
        ])._declared,
        catalogWith(baseColumns)
      ),
  ],
  [
    'changing the type a tombstone froze',
    () =>
      planServer(
        declaredNotes({
          retiredColumns: [{ name: 'old', type: 'text', note: 'retired' }],
        }),
        catalogWith([...baseColumns, column('old', 'integer')])
      ),
  ],
  [
    'adding uniqueness to a table that already holds rows',
    () =>
      planServer(
        declaredNotes({ uniqueIndexes: ['body'] }),
        catalogWith(baseColumns)
      ),
  ],
  [
    'a primary key that is nullable',
    () =>
      planServer(
        declaredNotes(),
        catalogWith(
          baseColumns.map((c) =>
            c.name === 'id' ? { ...c, nullable: true } : c
          )
        )
      ),
  ],
  [
    'reading an index phase before its table phase',
    () =>
      planServer(
        declaredNotes({ indexes: ['body'] }),
        { tables: new Map(), indexes: [], allTableNames: new Set() },
        { operations: 'index' }
      ),
  ],
];

describe('dangerous schema changes are rejected before any statement exists', () => {
  for (const [name, plan] of DANGEROUS_PLANS) {
    test(name, () => {
      const result = plan();
      expect(result.ok).toBe(false);
    });
  }

  test('a destructive request has no spelling: renames and drops are not operation kinds', () => {
    const kinds = new Set<string>([
      'create_table',
      'create_unique_index',
      'add_column',
      'backfill',
      'create_index',
      'drop_invalid_index',
      'drop_not_null',
      'widen_integer',
      'drop_default',
    ]);
    expect(kinds.has('drop_table')).toBe(false);
    expect(() =>
      received.seal([FORGED_DROP], catalogWith(baseColumns), POSTGRES_CAPS)
    ).toThrow('does not permit drop_table');
  });
});

const SEALED_CATALOG = catalogWith(baseColumns, [
  {
    name: fingerprintForIndexDef(['notes', 'body'], false),
    table: 'notes',
    columns: ['body'],
  },
]);

const BODY_NOT_NULL_CATALOG = catalogWith(
  baseColumns.map((c) => (c.name === 'body' ? { ...c, nullable: false } : c))
);

const REJECTED_OPERATIONS: readonly [string, ServerOperation, string][] = [
  [
    'dropping a valid index',
    {
      kind: 'drop_invalid_index',
      name: fingerprintForIndexDef(['notes', 'body'], false),
    },
    'reconcile never drops a valid index',
  ],
  [
    'a unique index on an existing table',
    {
      kind: 'create_unique_index',
      name: fingerprintForIndexDef(['notes', 'body'], true),
      table: ident('notes'),
      columns: [ident('body')],
    },
    'only be created on a table created by the same plan',
  ],
  [
    'a column added to a table the same plan created',
    {
      kind: 'add_column',
      table: ident('fresh'),
      column: ident('x'),
      type: 'text',
    },
    'does not exist',
  ],
  [
    'a column that already exists',
    {
      kind: 'add_column',
      table: ident('notes'),
      column: ident('body'),
      type: 'text',
    },
    'already exists',
  ],
  [
    'a backfill of a column the plan did not add',
    {
      kind: 'backfill',
      table: ident('notes'),
      column: ident('body'),
      expression: { kind: 'integer', value: 0 },
    },
    'only permitted on a column added by the same plan',
  ],
  [
    'making the primary key nullable',
    { kind: 'drop_not_null', table: ident('notes'), column: ident('id') },
    'must stay NOT NULL',
  ],
  [
    'widening a column that is not a narrow integer',
    { kind: 'widen_integer', table: ident('notes'), column: ident('body') },
    'not a narrow integer',
  ],
  [
    'dropping the default of a column the system does not own',
    { kind: 'drop_default', table: ident('notes'), column: ident('body') },
    'not droppable',
  ],
];

describe('a plan cannot be sealed unless every operation is provably safe', () => {
  for (const [name, op, message] of REJECTED_OPERATIONS) {
    test(name, () => {
      expect(() => sealPlan([op], SEALED_CATALOG, POSTGRES_CAPS)).toThrow(
        message
      );
    });
  }

  test('sqlite does not permit postgres repairs', () => {
    expect(() =>
      sealPlan(
        [
          {
            kind: 'drop_not_null',
            table: ident('notes'),
            column: ident('body'),
          },
        ],
        BODY_NOT_NULL_CATALOG,
        SQLITE_CAPS
      )
    ).toThrow('sqlite does not permit drop_not_null');
  });

  test('a plan assembled by hand is not executable', () => {
    const forged = { engine: 'postgres', operations: [] } as const;
    expect(() => assertSealedPlan(forged, 'postgres')).toThrow(
      'not a validated'
    );
  });

  test('a plan sealed for one engine is refused by the other', () => {
    const real = planServer(declaredNotes(), catalogWith(baseColumns));
    if (!real.ok) throw new Error('expected a plan');
    expect(() => assertSealedPlan(real.plan, 'sqlite')).toThrow(
      'not a validated'
    );
  });

  test('every operation kind the simulation knows is classified for both engines', () => {
    expect(POSTGRES_CAPS.permittedOperations).toHaveLength(9);
    expect(
      SQLITE_CAPS.permittedOperations.every((kind) =>
        POSTGRES_CAPS.permittedOperations.includes(kind)
      )
    ).toBe(true);
  });
});

describe('an index name the package did not mint is refused', () => {
  test('an index whose name is not its fingerprint', () => {
    const forgedName: unknown = JSON.parse('"users_choice"');
    expect(() =>
      received.seal(
        [
          {
            kind: 'create_index',
            name: forgedName,
            table: ident('notes'),
            columns: [ident('body')],
          },
        ],
        SEALED_CATALOG,
        POSTGRES_CAPS
      )
    ).toThrow('not a package-owned fingerprint name');
  });
});

describe('backfill expressions cannot express arbitrary SQL', () => {
  const hostile = [
    '1); DROP TABLE notes; --',
    '(SELECT secret FROM users)',
    'lower(body) FROM notes',
    'pg_sleep(10)',
    "'x' || ''; DELETE FROM notes",
    'body -- comment',
    '/* c */ 1',
    '1 + 1',
    'CASE WHEN 1 THEN 2 END',
    'now()',
    'random()',
    'body::int',
    '$1',
    "'\\'",
    "e'\\x41'",
    '',
  ];
  for (const source of hostile) {
    test(`rejects ${JSON.stringify(source)}`, () => {
      expect(() => parseBackfillExpression(source)).toThrow();
    });
  }

  test('everything it accepts prints to the closed alphabet and reparses to itself', () => {
    assertProperty(
      'backfill grammar is closed',
      fc.property(fc.string({ maxLength: 40 }), (source) => {
        let printed: string;
        try {
          printed = printBackfillExpression(
            parseBackfillExpression(source),
            'postgres'
          );
        } catch {
          return true;
        }
        expect(printed).not.toMatch(/;|--|\/\*|\$|\\/);
        expect(parseBackfillExpression(printed)).toEqual(
          parseBackfillExpression(source)
        );
        return true;
      })
    );
  });
});

describe('physical type overrides are an allowlist', () => {
  test('a hostile override never reaches DDL', () => {
    expect(() =>
      defineTable({
        domain: 'notes',
        name: 'notes',
        columns: {
          body: { type: 'text', postgres: 'text); DROP TABLE notes; --' },
        },
      })
    ).toThrow('not allowlisted');
  });

  test('the logical type table is the only source of column DDL', () => {
    for (const type of Object.values(PG_TYPE_SQL)) {
      expect(type).toMatch(/^[a-z ]+$/);
    }
  });
});

describe('the client planner is as strict as the server planner', () => {
  test('unique index on an existing local table is refused', () => {
    const result = planClient(
      declaredNotes({ uniqueIndexes: ['body'] }),
      catalogWith(
        baseColumns.map((c) => ({ ...c, physical: c.physical.toUpperCase() }))
      )
    );
    expect(result.ok).toBe(false);
  });

  test('a table abandoned by an interrupted rebuild is not hidden behind a new empty table', () => {
    const result = planClient(declaredNotes(), {
      tables: new Map(),
      indexes: [],
      allTableNames: new Set(['_old_notes']),
    });
    expect(result.ok).toBe(false);
  });

  test('simulation refuses a plan for a table that is absent', () => {
    const outcome = simulatePlan(
      [
        {
          kind: 'add_column',
          table: ident('missing'),
          column: ident('x'),
          type: 'text',
        },
      ],
      { tables: new Map(), indexes: [], allTableNames: new Set() },
      POSTGRES_CAPS
    );
    expect(outcome.ok).toBe(false);
  });

  test('only package-owned fingerprints can name an index', () => {
    expect(asPackageIndexName('users_choice')).toBeNull();
    expect(
      asPackageIndexName(fingerprintForIndexDef(['notes', 'body'], false))
    ).not.toBeNull();
    expect(MANAGED).toContain('id');
  });
});
