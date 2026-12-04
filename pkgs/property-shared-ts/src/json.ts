import fc from 'fast-check';

export type JsonValue =
  | null
  | boolean
  | number
  | string
  | JsonValue[]
  | { readonly [k: string]: JsonValue };

export const arbFiniteNumber = (): fc.Arbitrary<number> =>
  fc
    .double({
      min: -1e9,
      max: 1e9,
      noNaN: true,
      noDefaultInfinity: true,
    })
    .filter((n) => !Object.is(n, -0));

export const arbJsonKey = (): fc.Arbitrary<string> =>
  fc.oneof(
    { arbitrary: fc.stringMatching(/^[a-z][a-z0-9_]{0,8}$/), weight: 5 },
    { arbitrary: fc.integer({ min: 0, max: 20 }).map(String), weight: 2 },
    { arbitrary: fc.constantFrom('', ' ', '🚀', '__proto__'), weight: 1 }
  );

const arbJsonLeaf = (): fc.Arbitrary<JsonValue> =>
  fc.oneof(
    fc.constant(null),
    fc.boolean(),
    arbFiniteNumber(),
    fc.string({ maxLength: 24 })
  );

const arbJsonContainer = (
  inner: fc.Arbitrary<JsonValue>
): fc.Arbitrary<JsonValue> =>
  fc.oneof(
    { arbitrary: arbJsonLeaf(), weight: 4 },
    { arbitrary: fc.array(inner, { maxLength: 4 }), weight: 2 },
    {
      arbitrary: fc.dictionary(arbJsonKey(), inner, { maxKeys: 4 }),
      weight: 2,
    }
  );

export const arbJsonValue = (maxDepth = 3): fc.Arbitrary<JsonValue> =>
  Array.from({ length: Math.max(0, maxDepth) }).reduce<fc.Arbitrary<JsonValue>>(
    (inner) => arbJsonContainer(inner),
    arbJsonLeaf()
  );

export const arbJsonObject = (
  maxDepth = 3
): fc.Arbitrary<Record<string, JsonValue>> =>
  fc.dictionary(arbJsonKey(), arbJsonValue(maxDepth), { maxKeys: 6 });
