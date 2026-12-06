export type ColumnType =
  | 'uuid'
  | 'text'
  | 'integer'
  | 'boolean'
  | 'timestamp'
  | 'json'
  | 'real'
  | 'blob'
  | 'numeric'
  | 'date';

export const COLUMN_TYPES: readonly ColumnType[] = [
  'uuid',
  'text',
  'integer',
  'boolean',
  'timestamp',
  'json',
  'real',
  'blob',
  'numeric',
  'date',
] as const;

export const COLUMN_TYPE_SET: ReadonlySet<string> = new Set(COLUMN_TYPES);

export const PRODUCT_COLUMN_TYPES: readonly ColumnType[] = [
  'uuid',
  'text',
  'integer',
  'boolean',
  'timestamp',
  'json',
] as const;

export const PRODUCT_COLUMN_TYPE_SET: ReadonlySet<string> = new Set(
  PRODUCT_COLUMN_TYPES
);

export const MANAGED_IMPLICIT_COLUMNS = {
  id: 'text',
  created_at: 'timestamp',
  updated_at: 'timestamp',
  deleted_at: 'timestamp',
} as const satisfies Record<string, ColumnType>;

export type ManagedImplicitColumn = keyof typeof MANAGED_IMPLICIT_COLUMNS;

export const MANAGED_IMPLICIT_COLUMN_NAMES: readonly ManagedImplicitColumn[] = [
  'id',
  'created_at',
  'updated_at',
  'deleted_at',
];

export const MANAGED_IMPLICIT_SET: ReadonlySet<string> = new Set(
  MANAGED_IMPLICIT_COLUMN_NAMES
);

export type SchemaIdent = string & {
  readonly __brand: 'SchemaIdent';
};

export type PhysicalIdent = string & {
  readonly __brand: 'PhysicalIdent';
};

export type PackagePrefixedIndexName = string & {
  readonly __brand: 'PackagePrefixedIndexName';
};

export type BackfillSpec = { readonly from: string } | { readonly sql: string };

export type DeclaredColumn = {
  readonly type: ColumnType;
  readonly renamedFrom?: string;
  readonly widenedFrom?: string;
  readonly backfill?: BackfillSpec;
  readonly physicalPostgres?: string;
  readonly physicalSqlite?: string;
};

export type DeclaredTable = Readonly<Record<string, DeclaredColumn>>;

export type DeclaredTables = Readonly<Record<string, DeclaredTable>>;

export type RetiredColumn = {
  readonly name: string;
  readonly type: ColumnType;
  readonly note: string;
};

export type RetiredTable = {
  readonly domain: string;
  readonly name: string;
  readonly note: string;
};

export type IndexDef = readonly [string, ...string[]];

export type PartialIndexDef = {
  readonly table: string;
  readonly columns: readonly [string, ...string[]];
  readonly whereNull: readonly [string, ...string[]];
};

export type Snapshot = {
  readonly tables: {
    readonly [table: string]: { readonly [column: string]: ColumnType };
  };
  readonly retiredColumns: {
    readonly [table: string]: {
      readonly [column: string]: {
        readonly type: ColumnType;
        readonly note: string;
      };
    };
  };
  readonly physicalOverrides: {
    readonly [table: string]: {
      readonly [column: string]: {
        readonly postgres?: string;
        readonly sqlite?: string;
      };
    };
  };
  readonly retiredTables: readonly {
    readonly name: string;
    readonly note: string;
  }[];
  readonly indexes: readonly IndexDef[];
  readonly uniqueIndexes: readonly IndexDef[];
  readonly partialIndexes?: readonly PartialIndexDef[];
};

export type ReadonlyDeclaredSchema = {
  readonly tables: DeclaredTables;
  readonly indexes: readonly IndexDef[];
  readonly uniqueIndexes: readonly IndexDef[];
  readonly partialIndexes?: readonly PartialIndexDef[];
  readonly retiredColumns: ReadonlyMap<string, RetiredColumn>;
  readonly retiredTables: ReadonlyMap<string, RetiredTable>;
};

export type Schema = {
  readonly snapshot: () => Snapshot;
  readonly _declared: ReadonlyDeclaredSchema;
};

export type SqlitePhysicalType = 'TEXT' | 'INTEGER' | 'REAL' | 'BLOB';

export type IntrospectedColumn = {
  readonly name: string;
  readonly type: ColumnType | SqlitePhysicalType | string;
  readonly physical: string;
  readonly nullable: boolean;
  readonly isPrimaryKey: boolean;
  readonly columnDefault?: string | null;
};

export type IntrospectedTable = {
  readonly name: string;
  readonly columns: readonly IntrospectedColumn[];
};

export type IntrospectedIndex = {
  readonly name: string;
  readonly table: string;
  readonly columns: readonly string[];
  readonly invalid?: boolean;
};

export type IntrospectedCatalog = {
  readonly tables: ReadonlyMap<string, IntrospectedTable>;
  readonly indexes: readonly IntrospectedIndex[];
  readonly allTableNames: ReadonlySet<string>;
};

export type DriftError = {
  readonly path: string;
  readonly message: string;
};

export function columnTypesOf(
  table: DeclaredTable
): Record<string, ColumnType> {
  const out: Record<string, ColumnType> = {};
  for (const [name, col] of Object.entries(table)) {
    out[name] = col.type;
  }
  return out;
}

export function simpleColumn(type: ColumnType): DeclaredColumn {
  return { type };
}
