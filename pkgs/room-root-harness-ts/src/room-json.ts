import { arbJsonValue } from '@pkgs/property-shared-ts/json';
import type { Arbitrary } from 'fast-check';
import fc from 'fast-check';

const arbRoomJsonKey = (): fc.Arbitrary<string> =>
  fc.stringMatching(/^[a-z][a-z0-9]{0,6}$/);

export const arbRoomJson = (): Arbitrary<unknown> => arbJsonValue(3);

export const arbKeyOrderPair = (): Arbitrary<{
  a: Record<string, unknown>;
  b: Record<string, unknown>;
}> =>
  fc
    .dictionary(arbRoomJsonKey(), arbJsonValue(2), { minKeys: 2, maxKeys: 6 })
    .map((dict) => {
      const entries = Object.entries(dict);
      const a: Record<string, unknown> = {};
      const b: Record<string, unknown> = {};
      for (const [k, v] of entries) a[k] = v;
      for (const [k, v] of [...entries].reverse()) b[k] = v;
      return { a, b };
    });
