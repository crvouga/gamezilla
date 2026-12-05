import { describe, expect, test } from 'bun:test';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { assertProperty } from '@pkgs/property-shared-ts/assert-property';
import type { RetainedResult } from '@pkgs/sync-engine-snapshots-client-ts/result-retention';
import { chooseEvictions } from '@pkgs/sync-engine-snapshots-client-ts/result-retention';
import fc from 'fast-check';

const arbRetained = fc
  .uniqueArray(fc.string({ minLength: 1, maxLength: 4 }), { maxLength: 14 })
  .chain((scopes) =>
    fc
      .array(
        fc.record({
          retention: fc.constantFrom('essential', 'opportunistic'),
          bytes: fc.integer({ min: 0, max: 100 }),
          last_read_at: fc.option(fc.constantFrom('a', 'b', 'c'), {
            nil: null,
          }),
          validated_at: fc.option(fc.constantFrom('x', 'y'), { nil: null }),
        }),
        { minLength: scopes.length, maxLength: scopes.length }
      )
      .map((rows): RetainedResult[] =>
        scopes.map((scope_hash, index) => ({
          scope_hash,
          ...present(rows[index], 'generated retention row'),
        }))
      )
  );

const arbLimits = fc.record({
  maxScopes: fc.integer({ min: 0, max: 10 }),
  maxBytes: fc.integer({ min: 0, max: 600 }),
});

const arbPinned = fc.array(fc.string({ minLength: 1, maxLength: 4 }), {
  maxLength: 6,
});

function totals(rows: readonly RetainedResult[], evicted: readonly string[]) {
  const gone = new Set(evicted);
  const kept = rows.filter((row) => !gone.has(row.scope_hash));
  return {
    count: kept.length,
    bytes: kept.reduce((sum, row) => sum + (row.bytes ?? 0), 0),
  };
}

function neverEvictsPinnedScopes(): void {
  assertProperty(
    'pinned safe',
    fc.property(arbRetained, arbLimits, arbPinned, (rows, limits, pins) => {
      const pinned = new Set(pins);
      const evicted = chooseEvictions(rows, pinned, limits);
      const known = new Set(rows.map((row) => row.scope_hash));
      for (const scope of evicted) {
        expect(pinned.has(scope)).toBe(false);
        expect(known.has(scope)).toBe(true);
      }
      expect(new Set(evicted).size).toBe(evicted.length);
    })
  );
}

function staysWithinBounds(): void {
  assertProperty(
    'bounded',
    fc.property(arbRetained, arbLimits, arbPinned, (rows, limits, pins) => {
      const pinned = new Set(pins);
      const evicted = chooseEvictions(rows, pinned, limits);
      const left = totals(rows, evicted);
      const everythingEvictable = totals(
        rows,
        rows
          .filter((row) => !pinned.has(row.scope_hash))
          .map((row) => row.scope_hash)
      );
      const reachable =
        everythingEvictable.count <= limits.maxScopes &&
        everythingEvictable.bytes <= limits.maxBytes;
      if (reachable) {
        expect(left.count <= limits.maxScopes).toBe(true);
        expect(left.bytes <= limits.maxBytes).toBe(true);
      }
      const within =
        totals(rows, []).count <= limits.maxScopes &&
        totals(rows, []).bytes <= limits.maxBytes;
      if (within) expect(evicted).toEqual([]);
    })
  );
}

function essentialAfterOpportunistic(): void {
  assertProperty(
    'tier order',
    fc.property(arbRetained, arbLimits, arbPinned, (rows, limits, pins) => {
      const pinned = new Set(pins);
      const evicted = chooseEvictions(rows, pinned, limits);
      const byScope = new Map(rows.map((row) => [row.scope_hash, row]));
      const firstEssential = evicted.findIndex(
        (scope) => byScope.get(scope)?.retention === 'essential'
      );
      if (firstEssential === -1) return;
      const evictedSet = new Set(evicted);
      for (const row of rows) {
        if (pinned.has(row.scope_hash) || row.retention === 'essential')
          continue;
        expect(evictedSet.has(row.scope_hash)).toBe(true);
      }
    })
  );
}

function isDeterministicUnderInputOrder(): void {
  assertProperty(
    'deterministic',
    fc.property(arbRetained, arbLimits, arbPinned, (rows, limits, pins) => {
      const pinned = new Set(pins);
      expect(chooseEvictions([...rows].reverse(), pinned, limits)).toEqual(
        chooseEvictions(rows, pinned, limits)
      );
    })
  );
}

function leastRecentlyReadGoesFirstWithinTier(): void {
  const rows: RetainedResult[] = [
    {
      scope_hash: 'new',
      retention: 'opportunistic',
      bytes: 1,
      last_read_at: '2026-02',
      validated_at: null,
    },
    {
      scope_hash: 'old',
      retention: 'opportunistic',
      bytes: 1,
      last_read_at: '2026-01',
      validated_at: null,
    },
  ];
  expect(
    chooseEvictions(rows, new Set(), { maxScopes: 1, maxBytes: 10 })
  ).toEqual(['old']);
}

describe('chooseEvictions', () => {
  test(
    'never evicts a pinned scope and never invents scopes',
    neverEvictsPinnedScopes
  );
  test(
    'stays within bounds whenever the unpinned scopes allow it',
    staysWithinBounds
  );
  test(
    'essential scopes are evicted only after every opportunistic candidate',
    essentialAfterOpportunistic
  );
  test('is deterministic under input order', isDeterministicUnderInputOrder);
  test(
    'least recently read goes first within a tier',
    leastRecentlyReadGoesFirstWithinTier
  );
});
