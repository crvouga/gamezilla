import { present } from '@pkgs/assert-root-shared-ts/present';
import { defineTable } from '@pkgs/db-schema-root-shared-ts/define-table';
import { fingerprintForIndexDef } from '@pkgs/db-schema-root-shared-ts/index-fingerprint';
import { registerTables } from '@pkgs/db-schema-root-shared-ts/register-tables';
import type {
  IntrospectedCatalog,
  IntrospectedColumn,
  IntrospectedIndex,
  IntrospectedTable,
  ReadonlyDeclaredSchema,
} from '@pkgs/db-schema-root-shared-ts/types';
import fc from 'fast-check';

export type Engine = 'postgres' | 'sqlite';

type ColumnKind = 'text' | 'integer';

export type TableSpec = {
  readonly name: string;
  readonly columns: readonly {
    readonly name: string;
    readonly type: ColumnKind;
    readonly backfilled: boolean;
  }[];
  readonly retired: readonly {
    readonly name: string;
    readonly type: ColumnKind;
  }[];
  readonly indexes: readonly number[];
  readonly uniques: readonly number[];
};

export type Deviation =
  | 'absent'
  | 'present'
  | 'wrong-type'
  | 'not-null'
  | 'narrow'
  | 'default';

export type CatalogSpec = {
  readonly tables: readonly {
    readonly present: boolean;
    readonly deviations: readonly Deviation[];
    readonly extras: number;
    readonly missingRetired: boolean;
    readonly invalidIndex: boolean;
    readonly foreignIndex: boolean;
  }[];
};

const columnKind = fc.constantFrom<ColumnKind>('text', 'integer');

function tableArb(at: number): fc.Arbitrary<TableSpec> {
  const name = at === 0 ? 'w' : `w_${String(at)}`;
  return fc
    .record({
      declared: fc.array(
        fc.record({ type: columnKind, backfilled: fc.boolean() }),
        { minLength: 1, maxLength: 4 }
      ),
      retired: fc.array(columnKind, { maxLength: 2 }),
      indexes: fc.array(fc.nat(3), { maxLength: 2 }),
      uniques: fc.array(fc.nat(3), { maxLength: 1 }),
    })
    .map(({ declared, retired, indexes, uniques }) => {
      const columns = declared.map((c, i) => ({
        name: `c${String(at)}_${String(i)}`,
        type: c.type,
        backfilled: c.backfilled && c.type === 'integer',
      }));
      const uniqueIndexes = [
        ...new Set(uniques.map((u) => u % columns.length)),
      ];
      return {
        name,
        columns,
        retired: retired.map((type, i) => ({
          name: `r${String(at)}_${String(i)}`,
          type,
        })),
        indexes: [...new Set(indexes.map((i) => i % columns.length))].filter(
          (i) => !uniqueIndexes.includes(i)
        ),
        uniques: uniqueIndexes,
      };
    });
}

export const schemaSpecArb: fc.Arbitrary<readonly TableSpec[]> = fc
  .integer({ min: 1, max: 3 })
  .chain((count) =>
    fc.tuple(...Array.from({ length: count }, (_, at) => tableArb(at)))
  );

const deviationArb: fc.Arbitrary<Deviation> = fc.oneof(
  { arbitrary: fc.constant<Deviation>('present'), weight: 12 },
  { arbitrary: fc.constant<Deviation>('absent'), weight: 3 },
  { arbitrary: fc.constant<Deviation>('not-null'), weight: 2 },
  { arbitrary: fc.constant<Deviation>('narrow'), weight: 2 },
  { arbitrary: fc.constant<Deviation>('default'), weight: 1 },
  { arbitrary: fc.constant<Deviation>('wrong-type'), weight: 1 }
);

export const catalogSpecArb = (tables: number): fc.Arbitrary<CatalogSpec> =>
  fc.record({
    tables: fc.array(
      fc.record({
        present: fc.oneof(
          { arbitrary: fc.constant(true), weight: 4 },
          { arbitrary: fc.constant(false), weight: 1 }
        ),
        deviations: fc.array(deviationArb, { minLength: 8, maxLength: 8 }),
        extras: fc.oneof(
          { arbitrary: fc.constant(0), weight: 9 },
          { arbitrary: fc.constant(1), weight: 1 }
        ),
        missingRetired: fc.boolean(),
        invalidIndex: fc.boolean(),
        foreignIndex: fc.boolean(),
      }),
      { minLength: tables, maxLength: tables }
    ),
  });

export function declaredOf(
  specs: readonly TableSpec[]
): ReadonlyDeclaredSchema {
  return registerTables(
    specs.map((table) =>
      defineTable({
        domain: 'w',
        name: table.name,
        columns: Object.fromEntries(
          table.columns.map((c) => [
            c.name,
            c.backfilled ? { type: c.type, backfill: { sql: '0' } } : c.type,
          ])
        ),
        indexes: table.indexes.map(
          (i) => present(table.columns[i], 'indexed column').name
        ),
        uniqueIndexes: table.uniques.map(
          (i) => present(table.columns[i], 'unique column').name
        ),
        retiredColumns: table.retired.map((r) => ({
          name: r.name,
          type: r.type,
          note: 'retired',
        })),
      })
    )
  )._declared;
}

const PG: Readonly<Record<string, string>> = {
  text: 'text',
  integer: 'bigint',
  timestamp: 'timestamptz',
};
const SQLITE: Readonly<Record<string, string>> = {
  text: 'TEXT',
  integer: 'INTEGER',
  timestamp: 'TEXT',
};

function physical(engine: Engine, type: string, narrow: boolean): string {
  if (engine === 'sqlite') return SQLITE[type] ?? 'TEXT';
  return narrow && type === 'integer' ? 'int4' : (PG[type] ?? 'text');
}

function actualKind(type: ColumnKind, deviation: Deviation): ColumnKind {
  if (deviation !== 'wrong-type') return type;
  return type === 'text' ? 'integer' : 'text';
}

function isNarrow(
  engine: Engine,
  deviation: Deviation,
  actual: ColumnKind
): boolean {
  return (
    engine === 'postgres' && deviation === 'narrow' && actual === 'integer'
  );
}

function isNullable(engine: Engine, deviation: Deviation): boolean {
  return !(engine === 'postgres' && deviation === 'not-null');
}

function managedColumns(
  engine: Engine,
  deviations: readonly Deviation[]
): IntrospectedColumn[] {
  const names = ['id', 'created_at', 'updated_at', 'deleted_at'];
  return names.map((name, i) => {
    const type = name === 'id' ? 'text' : 'timestamp';
    const hasDefault =
      engine === 'postgres' && deviations[i] === 'default' && name !== 'id';
    return {
      name,
      type,
      physical: physical(engine, type, false),
      nullable: name !== 'id',
      isPrimaryKey: name === 'id',
      columnDefault: hasDefault ? 'now()' : null,
    };
  });
}

function tableColumns(
  engine: Engine,
  spec: TableSpec,
  catalog: CatalogSpec['tables'][number]
): IntrospectedColumn[] {
  const cols = managedColumns(engine, catalog.deviations);
  const consider = (
    name: string,
    type: ColumnKind,
    slot: number,
    retired: boolean
  ): void => {
    const deviation =
      catalog.deviations[slot % catalog.deviations.length] ?? 'present';
    if (deviation === 'absent' && !(retired && !catalog.missingRetired)) return;
    const actual = actualKind(type, deviation);
    cols.push({
      name,
      type: actual,
      physical: physical(engine, actual, isNarrow(engine, deviation, actual)),
      nullable: isNullable(engine, deviation),
      isPrimaryKey: false,
      columnDefault: null,
    });
  };
  spec.columns.forEach((c, i) => consider(c.name, c.type, 4 + i, false));
  spec.retired.forEach((r, i) => consider(r.name, r.type, 4 + i, true));
  for (let i = 0; i < catalog.extras; i += 1) {
    cols.push({
      name: `extra_${spec.name}_${String(i)}`,
      type: 'text',
      physical: physical(engine, 'text', false),
      nullable: true,
      isPrimaryKey: false,
      columnDefault: null,
    });
  }
  return cols;
}

export function catalogOf(
  engine: Engine,
  specs: readonly TableSpec[],
  catalogSpec: CatalogSpec
): IntrospectedCatalog {
  const tables = new Map<string, IntrospectedTable>();
  const indexes: IntrospectedIndex[] = [];
  for (const [at, spec] of specs.entries()) {
    const entry = catalogSpec.tables[at];
    if (entry === undefined || !entry.present) continue;
    tables.set(spec.name, {
      name: spec.name,
      columns: tableColumns(engine, spec, entry),
    });
    for (const u of spec.uniques) {
      const col = present(spec.columns[u], 'unique column').name;
      indexes.push({
        name: fingerprintForIndexDef([spec.name, col], true),
        table: spec.name,
        columns: [col],
      });
    }
    spec.indexes.forEach((i, position) => {
      const col = present(spec.columns[i], 'indexed column').name;
      indexes.push({
        name: fingerprintForIndexDef([spec.name, col], false),
        table: spec.name,
        columns: [col],
        ...(entry.invalidIndex && position === 0 ? { invalid: true } : {}),
      });
    });
    if (entry.foreignIndex && spec.columns[0] !== undefined) {
      indexes.push({
        name: fingerprintForIndexDef(
          [spec.name, spec.columns[0].name, 'extra'],
          false
        ),
        table: spec.name,
        columns: [spec.columns[0].name],
      });
    }
  }
  return { tables, indexes, allTableNames: new Set(tables.keys()) };
}
