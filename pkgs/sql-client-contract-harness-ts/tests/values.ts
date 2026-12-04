import { arbJsonValue } from '@pkgs/property-shared-ts/json';
import fc from 'fast-check';
import type { LogicalColumnType } from './canonical-dump';

export const INTEGER_LANDMINES: readonly number[] = [
  0,
  1,
  -1,
  2 ** 31 - 1,
  2 ** 31,
  -(2 ** 31),
  Number.MAX_SAFE_INTEGER,
];

export const UNSAFE_INTEGER_STRINGS: readonly string[] = [
  String(BigInt(Number.MAX_SAFE_INTEGER) + 1n),
  String(-(BigInt(Number.MAX_SAFE_INTEGER) + 1n)),
];

export const arbSafeInteger = (): fc.Arbitrary<number> =>
  fc.oneof(
    fc.constantFrom(...INTEGER_LANDMINES),
    fc.integer({ min: -10_000, max: 10_000 })
  );

export const arbIntegerBind = (): fc.Arbitrary<number | string> =>
  arbSafeInteger();

const ISO_TIMESTAMPS = [
  '2020-01-01T00:00:00.000Z',
  '1970-01-01T00:00:00.000Z',
  '2038-01-19T03:14:07.000Z',
] as const;

const DATES = ['2020-01-01', '1970-01-01', '2099-12-31'] as const;

function nullable<Value>(arb: fc.Arbitrary<Value>): fc.Arbitrary<unknown> {
  return fc.oneof(fc.constant(null), arb);
}

const arbText = (): fc.Arbitrary<unknown> =>
  fc.oneof(
    fc.constant(null),
    fc.string({ minLength: 1, maxLength: 24 }),
    fc.constantFrom('hello', 'ユニコード', 'a'.repeat(40))
  );

const arbJson = (): fc.Arbitrary<unknown> =>
  fc.oneof(
    fc.constant(null),
    arbJsonValue(2),
    fc.constant({ n: 42, nested: { k: [1, 2] } })
  );

const arbReal = (): fc.Arbitrary<unknown> =>
  nullable(
    fc
      .double({
        min: -1e6,
        max: 1e6,
        noNaN: true,
        noDefaultInfinity: true,
      })
      .filter((n) => n === 0 || (Number.isFinite(n) && Math.abs(n) >= 1e-3))
  );

const arbNumeric = (): fc.Arbitrary<unknown> =>
  fc.oneof(
    fc.constant(null),
    arbSafeInteger().map(String),
    fc.constantFrom('0.5', '999999999999999999')
  );

const ARBITRARY_BY_TYPE: Record<
  LogicalColumnType,
  () => fc.Arbitrary<unknown>
> = {
  uuid: arbText,
  text: arbText,
  integer: () => nullable(arbIntegerBind()),
  boolean: () => nullable(fc.boolean()),
  timestamp: () => nullable(fc.constantFrom(...ISO_TIMESTAMPS)),
  date: () => nullable(fc.constantFrom(...DATES)),
  json: arbJson,
  real: arbReal,
  numeric: arbNumeric,
  blob: () => nullable(fc.uint8Array({ minLength: 0, maxLength: 16 })),
};

export function arbValueForType(
  type: LogicalColumnType
): fc.Arbitrary<unknown> {
  return ARBITRARY_BY_TYPE[type]();
}
