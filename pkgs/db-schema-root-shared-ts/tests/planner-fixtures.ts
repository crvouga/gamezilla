import type {
  ClientOperation,
  ServerOperation,
} from '@pkgs/db-schema-root-shared-ts/operations';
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

export function table(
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

export function catalog(input: {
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

export function declared(
  tables: Parameters<typeof registerTables>[0]
): ReadonlyDeclaredSchema {
  return registerTables(tables)._declared;
}

export function addedColumns(
  ops: readonly (ClientOperation | ServerOperation)[]
): string[] {
  return ops.flatMap((op) =>
    op.kind === 'add_column' ? [String(op.column)] : []
  );
}
