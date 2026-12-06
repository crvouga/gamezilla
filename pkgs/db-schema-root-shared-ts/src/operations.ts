import type { BackfillExpression } from './backfill-expression';
import type { Engine } from './dialect-caps';
import type {
  ColumnType,
  DriftError,
  PackagePrefixedIndexName,
  SchemaIdent,
} from './types';

export type CreateTableColumn = {
  readonly name: SchemaIdent;
  readonly type: ColumnType;
  readonly isPrimaryKey: boolean;
  readonly physicalPostgres?: string;
  readonly physicalSqlite?: string;
};

export type ServerOperation =
  | {
      readonly kind: 'create_table';
      readonly table: SchemaIdent;
      readonly columns: readonly CreateTableColumn[];
    }
  | {
      readonly kind: 'create_unique_index';
      readonly name: PackagePrefixedIndexName;
      readonly table: SchemaIdent;
      readonly columns: readonly SchemaIdent[];
    }
  | {
      readonly kind: 'add_column';
      readonly table: SchemaIdent;
      readonly column: SchemaIdent;
      readonly type: ColumnType;
      readonly physicalPostgres?: string;
      readonly physicalSqlite?: string;
    }
  | {
      readonly kind: 'backfill';
      readonly table: SchemaIdent;
      readonly column: SchemaIdent;
      readonly expression: BackfillExpression;
    }
  | {
      readonly kind: 'create_index';
      readonly name: PackagePrefixedIndexName;
      readonly table: SchemaIdent;
      readonly columns: readonly SchemaIdent[];
      readonly whereNull?: readonly SchemaIdent[];
    }
  | {
      readonly kind: 'drop_invalid_index';
      readonly name: PackagePrefixedIndexName;
    }
  | {
      readonly kind: 'drop_not_null';
      readonly table: SchemaIdent;
      readonly column: SchemaIdent;
    }
  | {
      readonly kind: 'widen_integer';
      readonly table: SchemaIdent;
      readonly column: SchemaIdent;
    }
  | {
      readonly kind: 'drop_default';
      readonly table: SchemaIdent;
      readonly column: SchemaIdent;
    };

export type ClientOperation = Extract<
  ServerOperation,
  {
    readonly kind:
      | 'create_table'
      | 'create_unique_index'
      | 'add_column'
      | 'backfill'
      | 'create_index';
  }
>;

export type SealedPlan = {
  readonly engine: Engine;
  readonly operations: readonly ServerOperation[];
};

export type PlanServerResult =
  | {
      readonly ok: true;
      readonly operations: readonly ServerOperation[];
      readonly plan: SealedPlan;
    }
  | {
      readonly ok: false;
      readonly drift: readonly DriftError[];
    };

export type PlanClientResult =
  | {
      readonly ok: true;
      readonly operations: readonly ClientOperation[];
      readonly plan: SealedPlan;
    }
  | {
      readonly ok: false;
      readonly drift: readonly DriftError[];
    };

export const SERVER_OPERATION_KINDS = [
  'create_table',
  'create_unique_index',
  'add_column',
  'backfill',
  'create_index',
  'drop_invalid_index',
  'drop_not_null',
  'widen_integer',
  'drop_default',
] as const satisfies readonly ServerOperation['kind'][];

export const CLIENT_OPERATION_KINDS = [
  'create_table',
  'create_unique_index',
  'add_column',
  'backfill',
  'create_index',
] as const satisfies readonly ClientOperation['kind'][];
