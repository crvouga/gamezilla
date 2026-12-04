import { describe, expect, test } from 'bun:test';
import { assertProperty } from '@pkgs/property-shared-ts/assert-property';
import {
  canonicalJson,
  hashResultSnapshot,
  resultScopeQualifier,
  scopeHash,
} from '@pkgs/sync-engine-shared-ts/canonical';
import fc from 'fast-check';

const arbJson = fc.jsonValue({ maxDepth: 3 });
const arbSources = fc.uniqueArray(fc.string({ minLength: 1, maxLength: 6 }), {
  maxLength: 5,
});
const arbSnapshot = fc.record({
  value: arbJson,
  sources: arbSources,
  sourceAsOf: fc.option(fc.constant('2026-01-01T00:00:00.000Z'), { nil: null }),
  period: fc.option(fc.string({ minLength: 1, maxLength: 5 }), { nil: null }),
});

describe('canonicalJson', () => {
  test('is independent of object key order', () => {
    assertProperty(
      'key order',
      fc.property(
        fc.dictionary(fc.string({ minLength: 1, maxLength: 4 }), fc.integer()),
        (record) => {
          const reversed = Object.fromEntries(Object.entries(record).reverse());
          expect(canonicalJson(reversed)).toBe(canonicalJson(record));
        }
      )
    );
  });
});

describe('hashResultSnapshot', () => {
  test('is stable under source order and value key order', () => {
    assertProperty(
      'stable hash',
      fc.property(arbSnapshot, (snapshot) => {
        const shuffled = {
          ...snapshot,
          sources: [...snapshot.sources].reverse(),
        };
        expect(hashResultSnapshot(shuffled)).toBe(hashResultSnapshot(snapshot));
        const roundTripped = {
          ...snapshot,
          value: JSON.parse(JSON.stringify(snapshot.value)),
        };
        expect(hashResultSnapshot(roundTripped)).toBe(
          hashResultSnapshot(snapshot)
        );
      })
    );
  });

  test('is sensitive to value, sources, sourceAsOf and period', () => {
    assertProperty(
      'sensitive hash',
      fc.property(arbSnapshot, arbJson, (snapshot, other) => {
        const base = hashResultSnapshot(snapshot);
        if (canonicalJson(other) !== canonicalJson(snapshot.value))
          expect(hashResultSnapshot({ ...snapshot, value: other })).not.toBe(
            base
          );
        expect(
          hashResultSnapshot({
            ...snapshot,
            sources: [...snapshot.sources, 'zz_extra'],
          })
        ).not.toBe(base);
        expect(
          hashResultSnapshot({
            ...snapshot,
            sourceAsOf: '2027-02-02T00:00:00.000Z',
          })
        ).not.toBe(base);
        expect(
          hashResultSnapshot({
            ...snapshot,
            period: `${snapshot.period ?? ''}x`,
          })
        ).not.toBe(base);
      })
    );
  });
});

describe('scope identity', () => {
  const base = { version: 1, period: null, actorId: 'alice' };

  test('actor, version, period and params each separate scopes', () => {
    const scope = (
      qualifier: Parameters<typeof resultScopeQualifier>[0],
      params: unknown = { a: 1 }
    ) => scopeHash('q', params, resultScopeQualifier(qualifier));
    const reference = scope(base);
    expect(scope({ ...base, actorId: 'bob' })).not.toBe(reference);
    expect(scope({ ...base, version: 2 })).not.toBe(reference);
    expect(scope({ ...base, period: '2026-W01' })).not.toBe(reference);
    expect(scope(base, { a: 2 })).not.toBe(reference);
    expect(scope(base, { a: 1 })).toBe(reference);
  });

  test('distinct (actor, version, period) tuples never collide', () => {
    assertProperty(
      'qualifier injective',
      fc.property(
        fc.record({
          version: fc.integer({ min: 1, max: 5 }),
          period: fc.option(fc.string({ maxLength: 4 }), { nil: null }),
          actorId: fc.string({ maxLength: 4 }),
        }),
        fc.record({
          version: fc.integer({ min: 1, max: 5 }),
          period: fc.option(fc.string({ maxLength: 4 }), { nil: null }),
          actorId: fc.string({ maxLength: 4 }),
        }),
        (a, b) => {
          fc.pre(JSON.stringify(a) !== JSON.stringify(b));
          expect(resultScopeQualifier(a)).not.toBe(resultScopeQualifier(b));
        }
      )
    );
  });

  test('an entity scope hash is unchanged when no qualifier is given', () => {
    expect(scopeHash('notes', { a: 1 })).toBe(scopeHash('notes', { a: 1 }));
    expect(scopeHash('notes', { a: 1 })).not.toBe(
      scopeHash('notes', { a: 1 }, resultScopeQualifier(base))
    );
    expect(scopeHash('notes', { b: 1, a: 2 })).toBe(
      scopeHash('notes', { a: 2, b: 1 })
    );
  });
});
