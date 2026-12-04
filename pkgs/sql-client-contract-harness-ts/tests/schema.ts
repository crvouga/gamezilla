import fc from 'fast-check';
import type { LogicalColumnType } from './canonical-dump';

export type LogicalColumn = {
  readonly name: string;
  readonly type: LogicalColumnType;
};

export type LogicalTable = {
  readonly name: string;
  readonly columns: readonly LogicalColumn[];
};

export type LogicalSchema = {
  readonly tables: readonly LogicalTable[];
};

const COLUMN_TYPES: readonly LogicalColumnType[] = [
  'text',
  'integer',
  'boolean',
  'timestamp',
  'json',
  'real',
  'numeric',
  'date',
];

const RESERVED_IDENT = new Set([
  'all',
  'analyse',
  'analyze',
  'alter',
  'and',
  'any',
  'array',
  'as',
  'asc',
  'asymmetric',
  'both',
  'by',
  'case',
  'cast',
  'check',
  'collate',
  'column',
  'constraint',
  'create',
  'cross',
  'current_catalog',
  'current_date',
  'current_role',
  'current_time',
  'current_user',
  'default',
  'deferrable',
  'delete',
  'desc',
  'distinct',
  'do',
  'drop',
  'else',
  'end',
  'except',
  'false',
  'fetch',
  'for',
  'foreign',
  'from',
  'full',
  'grant',
  'group',
  'having',
  'id',
  'in',
  'index',
  'initially',
  'inner',
  'insert',
  'intersect',
  'into',
  'is',
  'join',
  'lateral',
  'leading',
  'left',
  'like',
  'limit',
  'localtime',
  'natural',
  'not',
  'null',
  'offset',
  'on',
  'only',
  'or',
  'order',
  'outer',
  'placing',
  'primary',
  'references',
  'returning',
  'right',
  'select',
  'session_user',
  'set',
  'some',
  'symmetric',
  'table',
  'then',
  'to',
  'trailing',
  'true',
  'union',
  'unique',
  'update',
  'user',
  'using',
  'values',
  'variadic',
  'view',
  'when',
  'where',
  'window',
  'with',
]);

const IDENT = fc
  .stringMatching(/^[a-z][a-z0-9_]{0,11}$/)
  .filter((s) => !RESERVED_IDENT.has(s));

export const arbColumnType = (): fc.Arbitrary<LogicalColumnType> =>
  fc.constantFrom(...COLUMN_TYPES);

export const arbLogicalColumn = (): fc.Arbitrary<LogicalColumn> =>
  fc.record({
    name: IDENT,
    type: arbColumnType(),
  });

export const arbLogicalTable = (name: string): fc.Arbitrary<LogicalTable> =>
  fc
    .uniqueArray(arbLogicalColumn(), {
      minLength: 1,
      maxLength: 4,
      selector: (c) => c.name,
    })
    .map((columns) => ({
      name,
      columns: [{ name: 'id', type: 'text' as const }, ...columns],
    }));

const arbUniqueTableSuffix = (): fc.Arbitrary<string> =>
  fc.stringMatching(/^[0-9a-f]{12}$/);

export const arbLogicalSchema = (): fc.Arbitrary<LogicalSchema> =>
  fc
    .tuple(arbLogicalTable('t'), arbUniqueTableSuffix())
    .map(([table, suffix]) => ({
      tables: [{ ...table, name: `t_${suffix}` }],
    }));
