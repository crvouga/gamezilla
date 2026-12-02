import { describe, expect, test } from 'bun:test';
import { assertProperty } from '@pkgs/property-shared-ts/assert-property';
import {
  arbJsonKey,
  arbJsonObject,
  arbJsonValue,
} from '@pkgs/property-shared-ts/json';
import {
  canonicalRoomJson,
  fnv1a64Hex,
  hashRoomState,
} from '@pkgs/room-root-shared-ts/hash-room-state';
import fc from 'fast-check';

const SHUFFLE_MODULUS = 104_729;
const WALK_STEP_LIMIT = 1_000_000;

function isRecordValue(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function shuffleMembers(value: unknown, seed: number): unknown {
  if (!isRecordValue(value)) return value;
  return Object.fromEntries(
    Object.entries(value)
      .map((entry, index) => ({
        entry,
        rank: (index * 7919 + seed) % SHUFFLE_MODULUS,
      }))
      .sort((a, b) => a.rank - b.rank)
      .map(({ entry }) => entry)
  );
}

function reorderKeys(value: unknown, seed: number): unknown {
  const text = JSON.stringify(value, (_key, nested: unknown) =>
    shuffleMembers(nested, seed)
  );
  return JSON.parse(text);
}

type UndefinedWalk = {
  readonly holder: object;
  readonly key: string;
  readonly source: unknown;
};

function placeUndefinedWalk(
  walk: UndefinedWalk,
  extra: string,
  pending: UndefinedWalk[]
): void {
  const { holder, key, source } = walk;
  if (source === null || typeof source !== 'object') {
    defineMember(holder, key, source);
    return;
  }
  if (Array.isArray(source)) {
    const out: unknown[] = [];
    defineMember(holder, key, out);
    for (const [index, entry] of source.entries())
      pending.push({ holder: out, key: String(index), source: entry });
    return;
  }
  const out: Record<string, unknown> = {};
  defineMember(holder, key, out);
  if (!Object.keys(source).includes(extra)) defineMember(out, extra, undefined);
  for (const [member, entry] of Object.entries(source))
    pending.push({ holder: out, key: member, source: entry });
}

function defineMember(holder: object, key: string, value: unknown): void {
  Object.defineProperty(holder, key, {
    value,
    enumerable: true,
    writable: true,
    configurable: true,
  });
}

function withUndefinedKeys(value: unknown, extra: string): unknown {
  const root: Record<string, unknown> = {};
  const pending: UndefinedWalk[] = [
    { holder: root, key: 'root', source: value },
  ];
  for (let step = 0; step < WALK_STEP_LIMIT; step++) {
    const walk = pending.pop();
    if (walk === undefined) return root['root'];
    placeUndefinedWalk(walk, extra, pending);
  }
  throw new RangeError('undefined-key walk exceeded its step limit');
}

describe('canonicalRoomJson / hashRoomState properties', () => {
  test('key insertion order never changes the canonical form or hash', () => {
    assertProperty(
      'key-order independence',
      fc.property(arbJsonObject(), fc.nat(), (obj, seed) => {
        const reordered = reorderKeys(obj, seed);
        expect(canonicalRoomJson(reordered)).toBe(canonicalRoomJson(obj));
        expect(fnv1a64Hex(canonicalRoomJson(reordered))).toBe(
          hashRoomState(obj)
        );
      })
    );
  });

  test('canonical form is a fixed point of parse → canonicalize', () => {
    assertProperty(
      'idempotence',
      fc.property(arbJsonValue(), (v) => {
        const once = canonicalRoomJson(v);
        expect(canonicalRoomJson(JSON.parse(once))).toBe(once);
      })
    );
  });

  test('array order is significant', () => {
    assertProperty(
      'array order significance',
      fc.property(
        fc.uniqueArray(arbJsonValue(1), {
          minLength: 2,
          maxLength: 5,
          selector: (v) => canonicalRoomJson(v),
        }),
        (items) => {
          const rotated = [...items.slice(1), items[0]];
          expect(canonicalRoomJson(rotated)).not.toBe(canonicalRoomJson(items));
        }
      )
    );
  });

  test('undefined-valued keys are omitted; undefined array slots become null', () => {
    assertProperty(
      'undefined handling',
      fc.property(arbJsonValue(), arbJsonKey(), (v, extra) => {
        expect(canonicalRoomJson(withUndefinedKeys(v, extra))).toBe(
          canonicalRoomJson(v)
        );
        expect(canonicalRoomJson([v, undefined])).toBe(
          canonicalRoomJson([v, null])
        );
      })
    );
  });
});

describe('canonicalRoomJson / hashRoomState hashing', () => {
  test('hash is a 16-hex-digit FNV-1a digest of the canonical form', () => {
    assertProperty(
      'hash shape',
      fc.property(arbJsonObject(), (obj) => {
        const h = hashRoomState(obj);
        expect(h).toMatch(/^[0-9a-f]{16}$/);
        expect(h).toBe(fnv1a64Hex(canonicalRoomJson(obj)));
      })
    );
  });
});

describe('canonicalRoomJson / hashRoomState specs', () => {
  test('spec: FNV-1a 64 reference vectors', () => {
    expect(fnv1a64Hex('')).toBe('cbf29ce484222325');
    expect(fnv1a64Hex('a')).toBe('af63dc4c8601ec8c');
    expect(fnv1a64Hex('foobar')).toBe('85944171f73967e8');
  });

  test('spec: a `__proto__` key is hashed as data, not as [[Prototype]]', () => {
    const state = JSON.parse('{"__proto__":{"x":1},"a":2}');
    expect(canonicalRoomJson(state)).toBe('{"__proto__":{"x":1},"a":2}');
  });
});
