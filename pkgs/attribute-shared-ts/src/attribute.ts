import { assert } from '@pkgs/assert-root-shared-ts/singleton';
import type { JoinDot, Keyword } from '@pkgs/keyword-shared-ts/keyword';
import {
  assertLocalName,
  assertNamespacedKeyword,
  joinKeywordSegments,
  namespacePrefixOf,
} from '@pkgs/keyword-shared-ts/keyword';

export type AttributeState = Record<Keyword, unknown>;

export type DataType =
  | 'text'
  | 'uuid'
  | 'enum'
  | 'date'
  | 'timestamp'
  | 'time'
  | 'email'
  | 'url'
  | 'integer'
  | 'number'
  | 'bigint'
  | 'boolean'
  | 'binary'
  | 'json'
  | 'array';

export type DataTypeValue<D extends DataType> = D extends
  | 'text'
  | 'uuid'
  | 'enum'
  | 'date'
  | 'timestamp'
  | 'time'
  | 'email'
  | 'url'
  ? string
  : D extends 'integer' | 'number'
    ? number
    : D extends 'bigint'
      ? bigint
      : D extends 'boolean'
        ? boolean
        : D extends 'binary'
          ? Uint8Array
          : D extends 'json'
            ? Record<string, unknown>
            : D extends 'array'
              ? readonly unknown[]
              : never;

export type AttributeParser<T> = (value: unknown) => T;

export type AttributeIndexSpec = {
  readonly sortable: boolean;
  readonly unique: boolean;
};

export interface AttributeTag<
  T = unknown,
  K extends string = string,
  D extends DataType = DataType,
  Nullable extends boolean = boolean,
> {
  readonly key: K & Keyword;
  readonly dataType: D;
  readonly nullable: Nullable;
  readonly enumValues: readonly string[];
  readonly index: AttributeIndexSpec | null;
  readonly parse: AttributeParser<T>;
  (value: unknown): { readonly [P in K & Keyword]: T };
  from(state: AttributeState): T;
  indexed(opts?: {
    readonly sortable?: boolean;
    readonly unique?: boolean;
  }): AttributeTag<T, K, D, Nullable>;
}

export type AnyAttributeTag<T = unknown> = AttributeTag<
  T,
  string,
  DataType,
  boolean
>;

export type NamespacedKey<
  Prefix extends string,
  Name extends string,
> = `${Prefix}/${Name}`;

type TagOpts = {
  dataType: DataType;
  nullable: boolean;
  enumValues?: readonly string[];
  index?: AttributeIndexSpec | null;
};

const UN_INDEXABLE_DATA_TYPES: ReadonlySet<DataType> = new Set<DataType>([
  'json',
  'array',
  'binary',
]);

function normalizeIndexSpec(
  opts: { sortable?: boolean; unique?: boolean } | undefined
): AttributeIndexSpec {
  return Object.freeze({
    sortable: opts?.sortable === true,
    unique: opts?.unique === true,
  });
}

/**
 * Installs the members of a tag onto its callable. `methods` stay enumerable
 * and writable as before; every member of `readonlyMembers` becomes a
 * non-enumerable, non-writable, non-configurable own property.
 */
function sealTag<F extends object, M extends object, R extends object>(
  fn: F,
  methods: M,
  readonlyMembers: R
): F & M & R {
  const tag = Object.assign(fn, methods, readonlyMembers);
  for (const name of Object.keys(readonlyMembers)) {
    Object.defineProperty(tag, name, {
      enumerable: false,
      configurable: false,
      writable: false,
    });
  }
  return tag;
}

function isSingleKeyPatch<K extends string, T>(
  patch: Readonly<Record<string, T>>,
  key: K
): patch is { readonly [P in K]: T } {
  return Object.hasOwn(patch, key);
}

function singleKeyPatch<K extends string, T>(
  key: K,
  value: T
): { readonly [P in K]: T } {
  const patch = Object.fromEntries([[key, value]]);
  assert.ok(
    isSingleKeyPatch(patch, key),
    'Tiger: single-key patch must carry its key'
  );
  return patch;
}

/**
 * Builds tags through an explicit factory object. `indexed()` needs to create
 * another tag, and calling `createAttributeTag` by name from inside it would
 * make the builder reach itself. Going through this object hands the builder
 * over as data instead, so each `indexed()` call stays a single construction.
 */
const attributeTagFactory = { create: createAttributeTag };

function createAttributeTag<
  T,
  K extends string,
  D extends DataType,
  N extends boolean,
>(
  fullKey: K,
  parse: AttributeParser<T>,
  opts: TagOpts & { dataType: D; nullable: N }
): AttributeTag<T, K, D, N> {
  assert.nonEmptyString(fullKey, 'Tiger: attribute tag key must be non-empty');
  assert.ok(
    typeof parse === 'function',
    'Tiger: attribute parser must be a function'
  );
  assertNamespacedKeyword(assert, fullKey);

  const brandedKey = fullKey;
  const enumValues = Object.freeze([...(opts.enumValues ?? [])]);
  const index: AttributeIndexSpec | null = opts.index ?? null;

  const attr = (value: unknown): { readonly [P in K & Keyword]: T } =>
    singleKeyPatch(brandedKey, parse(value));
  const from = (state: AttributeState): T => parse(state[brandedKey]);
  const indexed = (indexOpts?: {
    sortable?: boolean;
    unique?: boolean;
  }): AttributeTag<T, K, D, N> => {
    assert.ok(
      !UN_INDEXABLE_DATA_TYPES.has(opts.dataType),
      'Tiger: indexed() not allowed on json/array/binary tags (no scalar column form)',
      { key: fullKey, dataType: opts.dataType }
    );
    return attributeTagFactory.create(fullKey, parse, {
      ...opts,
      index: normalizeIndexSpec(indexOpts),
    });
  };
  return sealTag(
    attr,
    { from, indexed },
    {
      key: brandedKey,
      dataType: opts.dataType,
      nullable: opts.nullable,
      enumValues,
      index,
      parse,
    }
  );
}

export interface AttributeNamespace<Prefix extends string = string> {
  readonly prefix: Prefix;
  ownsKey(key: string): boolean;

  text<const Name extends string, T extends string = string>(
    name: Name,
    parse: AttributeParser<T>
  ): AttributeTag<T, NamespacedKey<Prefix, Name>, 'text', false>;

  textOrNull<const Name extends string, T extends string = string>(
    name: Name,
    parse: AttributeParser<T | null>
  ): AttributeTag<T | null, NamespacedKey<Prefix, Name>, 'text', true>;

  uuid<const Name extends string>(
    name: Name,
    parse: AttributeParser<string>
  ): AttributeTag<string, NamespacedKey<Prefix, Name>, 'uuid', false>;

  uuidOrNull<const Name extends string>(
    name: Name,
    parse: AttributeParser<string | null>
  ): AttributeTag<string | null, NamespacedKey<Prefix, Name>, 'uuid', true>;

  enum<
    const Name extends string,
    const V extends readonly [string, ...string[]],
  >(
    name: Name,
    values: V,
    parse?: AttributeParser<V[number]>
  ): AttributeTag<V[number], NamespacedKey<Prefix, Name>, 'enum', false>;

  enumOrNull<
    const Name extends string,
    const V extends readonly [string, ...string[]],
  >(
    name: Name,
    values: V,
    parse?: AttributeParser<V[number] | null>
  ): AttributeTag<V[number] | null, NamespacedKey<Prefix, Name>, 'enum', true>;

  date<const Name extends string>(
    name: Name,
    parse: AttributeParser<string>
  ): AttributeTag<string, NamespacedKey<Prefix, Name>, 'date', false>;

  dateOrNull<const Name extends string>(
    name: Name,
    parse: AttributeParser<string | null>
  ): AttributeTag<string | null, NamespacedKey<Prefix, Name>, 'date', true>;

  timestamp<const Name extends string>(
    name: Name,
    parse: AttributeParser<string>
  ): AttributeTag<string, NamespacedKey<Prefix, Name>, 'timestamp', false>;

  timestampOrNull<const Name extends string>(
    name: Name,
    parse: AttributeParser<string | null>
  ): AttributeTag<
    string | null,
    NamespacedKey<Prefix, Name>,
    'timestamp',
    true
  >;

  time<const Name extends string>(
    name: Name,
    parse: AttributeParser<string>
  ): AttributeTag<string, NamespacedKey<Prefix, Name>, 'time', false>;

  timeOrNull<const Name extends string>(
    name: Name,
    parse: AttributeParser<string | null>
  ): AttributeTag<string | null, NamespacedKey<Prefix, Name>, 'time', true>;

  email<const Name extends string>(
    name: Name,
    parse: AttributeParser<string>
  ): AttributeTag<string, NamespacedKey<Prefix, Name>, 'email', false>;

  emailOrNull<const Name extends string>(
    name: Name,
    parse: AttributeParser<string | null>
  ): AttributeTag<string | null, NamespacedKey<Prefix, Name>, 'email', true>;

  url<const Name extends string>(
    name: Name,
    parse: AttributeParser<string>
  ): AttributeTag<string, NamespacedKey<Prefix, Name>, 'url', false>;

  urlOrNull<const Name extends string>(
    name: Name,
    parse: AttributeParser<string | null>
  ): AttributeTag<string | null, NamespacedKey<Prefix, Name>, 'url', true>;

  integer<const Name extends string, T extends number = number>(
    name: Name,
    parse: AttributeParser<T>
  ): AttributeTag<T, NamespacedKey<Prefix, Name>, 'integer', false>;

  integerOrNull<const Name extends string, T extends number = number>(
    name: Name,
    parse: AttributeParser<T | null>
  ): AttributeTag<T | null, NamespacedKey<Prefix, Name>, 'integer', true>;

  number<const Name extends string, T extends number = number>(
    name: Name,
    parse: AttributeParser<T>
  ): AttributeTag<T, NamespacedKey<Prefix, Name>, 'number', false>;

  numberOrNull<const Name extends string, T extends number = number>(
    name: Name,
    parse: AttributeParser<T | null>
  ): AttributeTag<T | null, NamespacedKey<Prefix, Name>, 'number', true>;

  bigint<const Name extends string>(
    name: Name,
    parse: AttributeParser<bigint>
  ): AttributeTag<bigint, NamespacedKey<Prefix, Name>, 'bigint', false>;

  bigintOrNull<const Name extends string>(
    name: Name,
    parse: AttributeParser<bigint | null>
  ): AttributeTag<bigint | null, NamespacedKey<Prefix, Name>, 'bigint', true>;

  boolean<const Name extends string>(
    name: Name,
    parse: AttributeParser<boolean>
  ): AttributeTag<boolean, NamespacedKey<Prefix, Name>, 'boolean', false>;

  booleanOrNull<const Name extends string>(
    name: Name,
    parse: AttributeParser<boolean | null>
  ): AttributeTag<boolean | null, NamespacedKey<Prefix, Name>, 'boolean', true>;

  binary<const Name extends string>(
    name: Name,
    parse: AttributeParser<Uint8Array>
  ): AttributeTag<Uint8Array, NamespacedKey<Prefix, Name>, 'binary', false>;

  binaryOrNull<const Name extends string>(
    name: Name,
    parse: AttributeParser<Uint8Array | null>
  ): AttributeTag<
    Uint8Array | null,
    NamespacedKey<Prefix, Name>,
    'binary',
    true
  >;

  json<
    const Name extends string,
    T extends Record<string, unknown> = Record<string, unknown>,
  >(
    name: Name,
    parse: AttributeParser<T>
  ): AttributeTag<T, NamespacedKey<Prefix, Name>, 'json', false>;

  jsonOrNull<
    const Name extends string,
    T extends Record<string, unknown> = Record<string, unknown>,
  >(
    name: Name,
    parse: AttributeParser<T | null>
  ): AttributeTag<T | null, NamespacedKey<Prefix, Name>, 'json', true>;

  array<
    const Name extends string,
    T extends readonly unknown[] = readonly unknown[],
  >(
    name: Name,
    parse: AttributeParser<T>
  ): AttributeTag<T, NamespacedKey<Prefix, Name>, 'array', false>;

  arrayOrNull<
    const Name extends string,
    T extends readonly unknown[] = readonly unknown[],
  >(
    name: Name,
    parse: AttributeParser<T | null>
  ): AttributeTag<T | null, NamespacedKey<Prefix, Name>, 'array', true>;
}

function defaultEnumParser<V extends readonly [string, ...string[]]>(
  values: V
): AttributeParser<V[number]> {
  const allowed = new Set<string>(values);
  const fallback = values[0];
  return (v: unknown): V[number] => {
    if (typeof v === 'string' && allowed.has(v)) return v;
    return fallback;
  };
}

function defaultEnumOrNullParser<V extends readonly [string, ...string[]]>(
  values: V
): AttributeParser<V[number] | null> {
  const allowed = new Set<string>(values);
  return (v: unknown): V[number] | null => {
    if (v === null || v === undefined) return null;
    if (typeof v === 'string' && allowed.has(v)) return v;
    return null;
  };
}

function assertEnumValues(values: readonly string[]): void {
  assert.array(values, 'enum values must be an array');
  assert.ok(values.length > 0, 'enum values must be non-empty');
  for (const v of values) {
    assert.nonEmptyString(v, 'enum value must be a non-empty string', {
      value: v,
    });
  }
}

function fullKeyFor<Prefix extends string, Name extends string>(
  prefix: Prefix,
  name: Name
): NamespacedKey<Prefix, Name> {
  assertLocalName(assert, name);
  const fullKey: NamespacedKey<Prefix, Name> = `${prefix}/${name}`;
  assertNamespacedKeyword(assert, fullKey);
  return fullKey;
}

function makeSimple<
  Prefix extends string,
  D extends DataType,
  N extends boolean,
>(prefix: Prefix, dataType: D, nullable: N) {
  return function bind<Name extends string, T>(
    name: Name,
    parse: AttributeParser<T>
  ): AttributeTag<T, NamespacedKey<Prefix, Name>, D, N> {
    return createAttributeTag(fullKeyFor(prefix, name), parse, {
      dataType,
      nullable,
      enumValues: [],
    });
  };
}

function makeEnum<Prefix extends string>(prefix: Prefix) {
  return function bind<
    Name extends string,
    V extends readonly [string, ...string[]],
  >(
    name: Name,
    values: V,
    parse?: AttributeParser<V[number]>
  ): AttributeTag<V[number], NamespacedKey<Prefix, Name>, 'enum', false> {
    assertEnumValues(values);
    return createAttributeTag(
      fullKeyFor(prefix, name),
      parse ?? defaultEnumParser(values),
      { dataType: 'enum', nullable: false, enumValues: values }
    );
  };
}

function makeEnumOrNull<Prefix extends string>(prefix: Prefix) {
  return function bind<
    Name extends string,
    V extends readonly [string, ...string[]],
  >(
    name: Name,
    values: V,
    parse?: AttributeParser<V[number] | null>
  ): AttributeTag<V[number] | null, NamespacedKey<Prefix, Name>, 'enum', true> {
    assertEnumValues(values);
    return createAttributeTag(
      fullKeyFor(prefix, name),
      parse ?? defaultEnumOrNullParser(values),
      { dataType: 'enum', nullable: true, enumValues: values }
    );
  };
}

function buildNamespace<Prefix extends string>(
  prefix: Prefix
): AttributeNamespace<Prefix> {
  return {
    prefix,
    ownsKey(key: string): boolean {
      const p = namespacePrefixOf(key);
      return p !== null && p === prefix;
    },
    text: makeSimple(prefix, 'text', false),
    textOrNull: makeSimple(prefix, 'text', true),
    uuid: makeSimple(prefix, 'uuid', false),
    uuidOrNull: makeSimple(prefix, 'uuid', true),
    enum: makeEnum(prefix),
    enumOrNull: makeEnumOrNull(prefix),
    date: makeSimple(prefix, 'date', false),
    dateOrNull: makeSimple(prefix, 'date', true),
    timestamp: makeSimple(prefix, 'timestamp', false),
    timestampOrNull: makeSimple(prefix, 'timestamp', true),
    time: makeSimple(prefix, 'time', false),
    timeOrNull: makeSimple(prefix, 'time', true),
    email: makeSimple(prefix, 'email', false),
    emailOrNull: makeSimple(prefix, 'email', true),
    url: makeSimple(prefix, 'url', false),
    urlOrNull: makeSimple(prefix, 'url', true),
    integer: makeSimple(prefix, 'integer', false),
    integerOrNull: makeSimple(prefix, 'integer', true),
    number: makeSimple(prefix, 'number', false),
    numberOrNull: makeSimple(prefix, 'number', true),
    bigint: makeSimple(prefix, 'bigint', false),
    bigintOrNull: makeSimple(prefix, 'bigint', true),
    boolean: makeSimple(prefix, 'boolean', false),
    booleanOrNull: makeSimple(prefix, 'boolean', true),
    binary: makeSimple(prefix, 'binary', false),
    binaryOrNull: makeSimple(prefix, 'binary', true),
    json: makeSimple(prefix, 'json', false),
    jsonOrNull: makeSimple(prefix, 'json', true),
    array: makeSimple(prefix, 'array', false),
    arrayOrNull: makeSimple(prefix, 'array', true),
  };
}

export function createAttrNamespace<const Segments extends readonly string[]>(
  ...segments: Segments
): AttributeNamespace<JoinDot<Segments>> {
  assert.ok(
    segments.length > 0,
    'createAttrNamespace requires at least one namespace segment'
  );
  const prefix = joinKeywordSegments(...segments);
  return buildNamespace(prefix);
}
