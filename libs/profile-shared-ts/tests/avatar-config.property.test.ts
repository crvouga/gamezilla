import { describe, expect, test } from 'bun:test';

import type { AvatarConfig } from '@libs/profile-shared-ts/avatar-config';
import {
  AvatarSeedGenerator,
  configsEqual,
  createDefaultAvatarConfig,
  DEFAULT_AVATAR_OPTIONS,
  DEFAULT_AVATAR_STYLE,
  parseAvatarConfig,
  resolveAvatarSeed,
  serializeAvatarConfig,
  serializeDefaultAvatarConfig,
} from '@libs/profile-shared-ts/avatar-config';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { assertProperty } from '@pkgs/property-shared-ts/assert-property';
import { arbJsonObject, arbJsonValue } from '@pkgs/property-shared-ts/json';
import fc from 'fast-check';

const arbConfig: fc.Arbitrary<AvatarConfig> = fc.record({
  style: fc.oneof(
    fc.constantFrom(DEFAULT_AVATAR_STYLE, 'lorelei', 'pixelArt'),
    fc.string({ minLength: 1, maxLength: 12 })
  ),
  seed: fc.string({ maxLength: 16 }),
  options: arbJsonObject(),
});

const arbShuffleOrder = fc.array(fc.nat({ max: 50 }), {
  minLength: 1,
  maxLength: 8,
});

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function shuffleKeys(
  value: Record<string, unknown>,
  order: readonly number[]
): Record<string, unknown> {
  const shuffleObjectEntries = (_key: string, node: unknown): unknown => {
    if (node === null || typeof node !== 'object' || Array.isArray(node)) {
      return node;
    }
    const shuffled = Object.entries(node)
      .map((entry, index) => ({
        entry,
        rank: order[index % order.length] ?? 0,
      }))
      .sort((a, b) => a.rank - b.rank)
      .map(({ entry }) => entry);
    return Object.fromEntries(shuffled);
  };
  const reordered: unknown = JSON.parse(
    JSON.stringify(value, shuffleObjectEntries)
  );
  if (!isRecord(reordered)) {
    throw new TypeError('shuffled options must stay an object');
  }
  return reordered;
}

function wireRoundTrips(): void {
  assertProperty(
    'parse . serialize = id',
    fc.property(arbConfig, (config) => {
      const wire = serializeAvatarConfig(config);
      const fromString = present(parseAvatarConfig(wire), 'parsed wire');
      expect(configsEqual(fromString, config)).toBe(true);
      expect(parseAvatarConfig(JSON.parse(wire))).toEqual(fromString);
      expect(serializeAvatarConfig(fromString)).toBe(wire);
    })
  );
}

function canonicalUnderKeyOrder(): void {
  assertProperty(
    'serialize invariant under key order',
    fc.property(arbConfig, arbShuffleOrder, (config, order) => {
      const reordered = {
        ...config,
        options: shuffleKeys(config.options, order),
      };
      expect(serializeAvatarConfig(reordered)).toBe(
        serializeAvatarConfig(config)
      );
      expect(configsEqual(reordered, config)).toBe(true);
    })
  );
}

function parseIsIdempotent(): void {
  assertProperty(
    'parse idempotent',
    fc.property(fc.oneof(arbJsonValue(), fc.string(), arbConfig), (raw) => {
      const once = parseAvatarConfig(raw);
      if (once === null) return;
      expect(once.style.length).toBeGreaterThan(0);
      expect(parseAvatarConfig(once)).toEqual(once);
      expect(parseAvatarConfig(serializeAvatarConfig(once))).toEqual(
        parseAvatarConfig(JSON.parse(serializeAvatarConfig(once)))
      );
    })
  );
}

function defaultConfigSeededByProfile(): void {
  assertProperty(
    'default config',
    fc.property(fc.string({ minLength: 1 }), (profileId) => {
      const config = createDefaultAvatarConfig(profileId);
      expect(config).toEqual({
        style: DEFAULT_AVATAR_STYLE,
        seed: profileId,
        options: { ...DEFAULT_AVATAR_OPTIONS },
      });
      expect(resolveAvatarSeed(config, 'fallback')).toBe(
        profileId.trim().length > 0 ? profileId.trim() : 'fallback'
      );
      expect(
        parseAvatarConfig(serializeDefaultAvatarConfig(profileId))
      ).toEqual(config);
    })
  );
}

function seedHasRequestedShape(): void {
  assertProperty(
    'seed shape',
    fc.property(
      fc.array(fc.double({ min: 0, max: 1, maxExcluded: true, noNaN: true }), {
        minLength: 1,
        maxLength: 16,
      }),
      fc.nat({ max: 24 }),
      (draws, length) => {
        let i = 0;
        const seed = new AvatarSeedGenerator(
          () => draws[i++ % draws.length] ?? 0
        ).generate(length);
        expect(seed).toMatch(new RegExp(`^[a-z0-9]{${length}}$`));
      }
    )
  );
}

describe('avatar config wire form', () => {
  test(
    'serialize then parse round-trips (string and parsed-object forms)',
    wireRoundTrips
  );
  test(
    'serialization is canonical: key order never matters',
    canonicalUnderKeyOrder
  );
  test('parse is total and idempotent over arbitrary input', parseIsIdempotent);
  test(
    'the default config is seeded by the profile id',
    defaultConfigSeededByProfile
  );
});

describe('AvatarSeedGenerator', () => {
  test(
    'draws length characters from [a-z0-9] for any random source in [0, 1)',
    seedHasRequestedShape
  );
});
