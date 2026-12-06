import {
  assertNoSchemaPrefixDuplicates,
  parseIndexesLiteral,
  parsePartialIndexesLiteral,
  parseRetiredColumnsLiteral,
  parseRetiredTablesLiteral,
  parseTablesLiteral,
} from './parse-schema-literal';
import { assertSnakeCaseIdent } from './snake-case';
import { buildSnapshot } from './snapshot';
import type {
  DeclaredColumn,
  ReadonlyDeclaredSchema,
  Schema,
  Snapshot,
} from './types';
import type { SchemaInput } from './validate-schema-types';

const MAX_DEEP_FREEZE_NODES = 65536;

function objectChildren(node: object): object[] {
  const children: object[] = [];
  for (const key of Reflect.ownKeys(node)) {
    const child: unknown = Reflect.get(node, key);
    if (child !== null && typeof child === 'object') children.push(child);
  }
  return children;
}

function deepFreeze<T>(value: T): T {
  if (value === null || typeof value !== 'object') return value;
  if (Object.isFrozen(value)) return value;
  const pending: object[] = [value];
  for (let step = 0; step < MAX_DEEP_FREEZE_NODES; step++) {
    const node = pending.pop();
    if (node === undefined) return value;
    if (Object.isFrozen(node)) continue;
    pending.push(...objectChildren(node));
    Object.freeze(node);
  }
  throw new Error('schema is too large to freeze');
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const ALLOWED_TOP_LEVEL_KEYS = new Set([
  'tables',
  'indexes',
  'uniqueIndexes',
  'partialIndexes',
  'retiredColumns',
  'retiredTables',
]);

function assertKnownTopLevelKeys(literal: Record<string, unknown>): void {
  for (const key of Object.keys(literal)) {
    if (!ALLOWED_TOP_LEVEL_KEYS.has(key)) {
      throw new Error(`unknown top-level key '${key}'`);
    }
  }
}

export type TableNamePolicy = {
  readonly domains: readonly string[];
};

export type DefineSchemaOptions = {
  readonly tableNamePolicy?: TableNamePolicy;
};

function assertMatchesTableNamePolicy(
  tableName: string,
  domains: readonly string[]
): void {
  if (domains.length === 0) {
    throw new Error('tableNamePolicy.domains: must be a non-empty array');
  }
  for (const domain of domains) {
    if (typeof domain !== 'string' || domain.length === 0) {
      throw new Error('tableNamePolicy.domains: each domain must be a string');
    }
    assertSnakeCaseIdent(domain, `tableNamePolicy.domains`);
  }
  const ok = domains.some(
    (d) => tableName === d || tableName.startsWith(`${d}_`)
  );
  if (!ok) {
    throw new Error(
      `tables.${tableName}: must equal or start with one of [${domains.join(', ')}] (got '${tableName}')`
    );
  }
}

function assertAllTablesMatchPolicy(
  tables: Record<string, Record<string, DeclaredColumn>>,
  policy: TableNamePolicy | undefined
): void {
  if (policy === undefined) return;
  for (const tableName of Object.keys(tables)) {
    assertMatchesTableNamePolicy(tableName, policy.domains);
  }
}

export function validateRuntime(
  literal: unknown,
  options?: DefineSchemaOptions
): ReadonlyDeclaredSchema {
  if (!isPlainObject(literal)) {
    throw new Error('schema: must be an object');
  }
  assertKnownTopLevelKeys(literal);
  const tables = parseTablesLiteral(literal['tables']);
  assertAllTablesMatchPolicy(tables, options?.tableNamePolicy);
  const retiredColumns = parseRetiredColumnsLiteral(
    literal['retiredColumns'],
    tables
  );
  const retiredTables = parseRetiredTablesLiteral(
    literal['retiredTables'],
    tables
  );
  const indexCtx = { tables };
  const crossSeen = new Set<string>();
  const indexes = parseIndexesLiteral({
    value: literal['indexes'],
    ctx: indexCtx,
    field: 'indexes',
    unique: false,
    crossSeen,
  });
  const uniqueIndexes = parseIndexesLiteral({
    value: literal['uniqueIndexes'],
    ctx: indexCtx,
    field: 'uniqueIndexes',
    unique: true,
    crossSeen,
  });
  const partialIndexes = parsePartialIndexesLiteral({
    value: literal['partialIndexes'],
    ctx: indexCtx,
  });
  assertNoSchemaPrefixDuplicates(indexes, uniqueIndexes, partialIndexes);
  return {
    tables,
    indexes,
    uniqueIndexes,
    partialIndexes,
    retiredColumns,
    retiredTables,
  };
}

export function sealSchema(declared: ReadonlyDeclaredSchema): Schema {
  const frozenDeclared = deepFreeze(declared);
  const schema: Schema = {
    snapshot(): Snapshot {
      return buildSnapshot(frozenDeclared);
    },
    _declared: frozenDeclared,
  };
  return deepFreeze(schema);
}

export function defineSchema<const T>(
  literal: SchemaInput<T>,
  options?: DefineSchemaOptions
): Schema {
  return sealSchema(validateRuntime(literal, options));
}
