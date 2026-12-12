import { present } from '@pkgs/assert-root-shared-ts/present';
import { assert } from '@pkgs/assert-root-shared-ts/singleton';
import { assertSqlIdentifier } from './assert-sql-identifier';

export type Value =
  | Record<string, unknown>
  | Array<unknown>
  | Date
  | Uint8Array
  | string
  | number
  | boolean
  | null
  | undefined;

export type RawValue = Value | Sql<unknown>;

export type SqlFragment = Sql<void>;

export const DEFAULT_LIST_SEPARATOR = ',';

export const DEFAULT_LIST_PREFIX = '';

export const DEFAULT_LIST_SUFFIX = '';

export const BULK_ROW_OPEN = '(';

export const BULK_ROW_CLOSE = ')';

export const MAX_BOUND_VALUES = 32766;

assert.ok(
  MAX_BOUND_VALUES >= 1,
  'MAX_BOUND_VALUES must allow at least one bound value'
);

type FlattenedSql = {
  readonly strings: string[];
  readonly values: Value[];
};

function assertNoSqlStatementBoundary(text: string, label: string): void {
  assert.ok(
    !text.includes(';'),
    `Sql: ${label} forbids semicolons (statement boundary)`,
    { text }
  );
  assert.ok(!text.includes('--'), `Sql: ${label} forbids line comments`, {
    text,
  });
  assert.ok(!text.includes('/*'), `Sql: ${label} forbids block comments`, {
    text,
  });
}

function assertSafeGlue(
  separator: string,
  prefix: string,
  suffix: string
): void {
  assertNoSqlStatementBoundary(separator, 'join/bulk separator');
  assertNoSqlStatementBoundary(prefix, 'join/bulk prefix');
  assertNoSqlStatementBoundary(suffix, 'join/bulk suffix');
}

function assertIndexInBounds(
  index: number,
  length: number,
  label: string
): void {
  assert.ok(index >= 0, `Sql: negative index (${label})`, { index, length });
  assert.ok(index < length, `Sql: index out of bounds (${label})`, {
    index,
    length,
  });
}

function atString(
  arr: readonly string[],
  index: number,
  label: string
): string {
  assertIndexInBounds(index, arr.length, label);
  return present(arr[index], 'arr[index]');
}

function atValue(arr: readonly Value[], index: number, label: string): Value {
  assertIndexInBounds(index, arr.length, label);
  return arr[index];
}

function atRawValue(
  arr: readonly RawValue[],
  index: number,
  label: string
): RawValue {
  assertIndexInBounds(index, arr.length, label);
  return arr[index];
}

function countFlattenedValues(rawValues: readonly RawValue[]): number {
  let len = 0;
  for (const value of rawValues) {
    if (value instanceof Sql) {
      len += value.values.length;
    } else {
      len += 1;
    }
  }
  assert.ok(len >= 0, 'Sql: flattened value count must be non-negative', {
    len,
  });
  assert.ok(
    len <= MAX_BOUND_VALUES,
    'Sql: flattened value count exceeds MAX_BOUND_VALUES',
    { len, max: MAX_BOUND_VALUES }
  );
  return len;
}

function appendNestedSql(
  result: { strings: string[]; values: Value[] },
  pos: number,
  child: Sql<unknown>,
  rawString: string
): number {
  assert.ok(pos < result.strings.length, 'Sql: nest write past strings end', {
    pos,
    stringsLength: result.strings.length,
  });
  assert.equals(
    child.strings.length,
    child.values.length + 1,
    'Sql: nested fragment strings/values invariant broken',
    { stringsLength: child.strings.length, valuesLength: child.values.length }
  );

  result.strings[pos] =
    atString(result.strings, pos, 'nest-prefix') +
    atString(child.strings, 0, 'child-prefix');

  const base = pos;
  for (let childIndex = 0; childIndex < child.values.length; childIndex++) {
    result.values[base + childIndex] = atValue(
      child.values,
      childIndex,
      'child-value'
    );
    result.strings[base + childIndex + 1] = atString(
      child.strings,
      childIndex + 1,
      'child-string'
    );
  }

  const end = base + child.values.length;
  result.strings[end] =
    atString(result.strings, end, 'nest-suffix') + rawString;
  return end;
}

function assertStringsValuesPair(
  strings: readonly string[],
  values: readonly Value[],
  label: string
): void {
  assert.ok(strings.length >= 1, `Sql: ${label} needs at least one string`, {
    stringsLength: strings.length,
  });
  assert.equals(
    strings.length,
    values.length + 1,
    `Sql: ${label} strings/values length mismatch`,
    { stringsLength: strings.length, valuesLength: values.length }
  );
}

function flattenSql(
  rawStrings: readonly string[],
  rawValues: readonly RawValue[]
): FlattenedSql {
  assert.ok(rawStrings.length >= 1, 'Sql: expected at least 1 string', {
    rawStringsLength: rawStrings.length,
    rawValuesLength: rawValues.length,
  });
  assert.equals(
    rawStrings.length,
    rawValues.length + 1,
    `Sql: expected ${rawStrings.length} strings to have ${rawStrings.length - 1} values`,
    {
      rawStringsLength: rawStrings.length,
      rawValuesLength: rawValues.length,
    }
  );

  const valuesLength = countFlattenedValues(rawValues);
  const values = new Array<Value>(valuesLength);
  const strings = new Array<string>(valuesLength + 1);
  strings[0] = atString(rawStrings, 0, 'raw-prefix');

  let pos = 0;
  const result = { strings, values };
  for (let i = 0; i < rawValues.length; i++) {
    const child = atRawValue(rawValues, i, 'raw-value');
    const rawString = atString(rawStrings, i + 1, 'raw-string');
    if (child instanceof Sql) {
      pos = appendNestedSql(result, pos, child, rawString);
    } else {
      values[pos++] = child;
      strings[pos] = rawString;
    }
  }

  assertStringsValuesPair(strings, values, 'flattened');
  return { strings, values };
}

function joinPlaceholders(
  strings: readonly string[],
  format: (index: number) => string
): string {
  assert.ok(strings.length >= 1, 'Sql: joinPlaceholders needs strings', {
    stringsLength: strings.length,
  });
  let value = atString(strings, 0, 'placeholder-prefix');
  for (let i = 1; i < strings.length; i++) {
    value += `${format(i)}${atString(strings, i, 'placeholder-part')}`;
  }
  return value;
}

function listGlueStrings(
  termCount: number,
  separator: string,
  prefix: string,
  suffix: string
): string[] {
  assert.ok(termCount >= 1, 'Sql: list needs at least one term', { termCount });
  assertSafeGlue(separator, prefix, suffix);
  return [prefix, ...Array(termCount - 1).fill(separator), suffix];
}

export class Sql<out T = void> {
  declare readonly $row: T;

  readonly values: readonly Value[];
  readonly strings: readonly string[];

  constructor(rawStrings: readonly string[], rawValues: readonly RawValue[]) {
    const flattened = flattenSql(rawStrings, rawValues);
    assertStringsValuesPair(flattened.strings, flattened.values, 'constructed');
    this.values = Object.freeze(flattened.values);
    this.strings = Object.freeze(flattened.strings);
  }

  get sql() {
    return joinPlaceholders(this.strings, () => '?');
  }

  get statement() {
    return joinPlaceholders(this.strings, (i) => `:${i}`);
  }

  get text() {
    return joinPlaceholders(this.strings, (i) => `$${i}`);
  }

  inspect() {
    return {
      sql: this.sql,
      statement: this.statement,
      text: this.text,
      values: this.values,
    };
  }

  [Symbol.for('nodejs.util.inspect.custom')]() {
    return this.inspect();
  }
}

export function join(
  values: readonly RawValue[],
  separator = DEFAULT_LIST_SEPARATOR,
  prefix = DEFAULT_LIST_PREFIX,
  suffix = DEFAULT_LIST_SUFFIX
): SqlFragment {
  assert.ok(
    values.length > 0,
    'Sql: join([]) expected a non-empty array of elements',
    { length: values.length }
  );
  assert.ok(
    values.length <= MAX_BOUND_VALUES,
    'Sql: join term count exceeds MAX_BOUND_VALUES',
    { length: values.length, max: MAX_BOUND_VALUES }
  );

  return new Sql<void>(
    listGlueStrings(values.length, separator, prefix, suffix),
    values
  );
}

export function bulk(
  data: ReadonlyArray<ReadonlyArray<RawValue>>,
  separator = DEFAULT_LIST_SEPARATOR,
  prefix = DEFAULT_LIST_PREFIX,
  suffix = DEFAULT_LIST_SUFFIX
): SqlFragment {
  assert.ok(
    data.length > 0,
    'Sql: bulk([]) expected a non-empty nested array',
    {
      rowCount: data.length,
    }
  );

  const first = atRawRow(data, 0);
  const columnCount = first.length;
  assert.ok(
    columnCount > 0,
    'Sql: bulk([[]]) expected nested arrays of multiple elements',
    { columnCount }
  );

  const rows = data.map((item, index) => {
    assert.equals(
      item.length,
      columnCount,
      `Sql: bulk([${index}][]) column count mismatch`,
      { index, actual: item.length, expected: columnCount }
    );
    return new Sql<void>(
      listGlueStrings(item.length, separator, BULK_ROW_OPEN, BULK_ROW_CLOSE),
      item
    );
  });

  return new Sql<void>(
    listGlueStrings(rows.length, separator, prefix, suffix),
    rows
  );
}

function atRawRow(
  data: ReadonlyArray<ReadonlyArray<RawValue>>,
  index: number
): readonly RawValue[] {
  const row = data[index];
  assert.ok(row !== undefined, 'Sql: bulk missing row', {
    index,
    rowCount: data.length,
  });
  return row;
}

export function raw<T = void>(value: string): Sql<T> {
  assert.string(value, 'Sql: raw() expects a string', { value });
  assertNoSqlStatementBoundary(value, 'raw()');
  return new Sql<T>([value], []);
}

function assertInterpolatedIdent(name: string, label: string): void {
  const parts = name.split('.');
  assert.ok(
    parts.length === 1 || parts.length === 2,
    `Sql: ${label} expects an identifier or alias.identifier`,
    { name }
  );
  for (const part of parts) {
    assertSqlIdentifier(part, `Sql: ${label} expects a valid SQL identifier`, {
      name,
    });
  }
}

export function ident(name: string): SqlFragment {
  assert.string(name, 'Sql: ident() expects a string', { name });
  assertInterpolatedIdent(name, 'ident()');
  return new Sql<void>([name], []);
}

export function idents(names: readonly string[]): SqlFragment {
  assert.ok(
    names.length > 0 && names.length <= MAX_BOUND_VALUES,
    'Sql: idents() needs between 1 and MAX_BOUND_VALUES identifiers',
    { length: names.length, max: MAX_BOUND_VALUES }
  );
  for (const name of names) {
    assert.string(name, 'Sql: idents() expects strings', { name });
    assertInterpolatedIdent(name, 'idents()');
  }
  return new Sql<void>([names.join(', ')], []);
}

export function unsafe<T = void>(value: string): Sql<T> {
  assert.string(value, 'Sql: unsafe() expects a string', { value });
  return new Sql<T>([value], []);
}

export const empty: SqlFragment = raw('');

assert.equals(empty.values.length, 0, 'empty must bind no values', {
  valuesLength: empty.values.length,
});
assert.equals(empty.strings.length, 1, 'empty must be a single string', {
  stringsLength: empty.strings.length,
});
assert.equals(empty.strings[0], '', 'empty string must be ""', {
  strings: empty.strings,
});

export default function sql<T>(
  strings: readonly string[],
  ...values: readonly RawValue[]
): Sql<T> {
  return new Sql<T>(strings, values);
}

export { sql };
