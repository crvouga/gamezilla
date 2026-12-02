import { describe, expect, test } from 'bun:test';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { assertProperty } from '@pkgs/property-shared-ts/assert-property';
import {
  rankEntries,
  topEntries,
} from '@pkgs/sync-engine-results-shared-ts/result-ranking';
import fc from 'fast-check';

const arbEntries = fc
  .uniqueArray(fc.string({ minLength: 1, maxLength: 6 }), { maxLength: 12 })
  .chain((ids) =>
    fc
      .array(fc.integer({ min: 0, max: 5 }), {
        minLength: ids.length,
        maxLength: ids.length,
      })
      .map((scores) =>
        ids.map((id, index) => ({
          id,
          score: present(scores[index], 'score'),
        }))
      )
  );

function byShuffleKey(seed: number) {
  return (a: { readonly id: string }, b: { readonly id: string }) =>
    ((a.id.length + seed) % 3) - ((b.id.length + seed) % 3);
}

function strictlyBetterCount(
  entries: readonly { readonly score: number }[],
  score: number
): number {
  return entries.filter((other) => other.score > score).length;
}

describe('rankEntries', () => {
  test('order is independent of input order and ties order by id', () => {
    assertProperty(
      'rank order',
      fc.property(arbEntries, fc.integer(), (entries, seed) => {
        const shuffled = [...entries].sort(byShuffleKey(seed));
        expect(rankEntries(shuffled)).toEqual(rankEntries(entries));
        const ranked = rankEntries(entries);
        for (let i = 1; i < ranked.length; i += 1) {
          const prev = present(ranked[i - 1], 'previous entry');
          const next = present(ranked[i], 'next entry');
          expect(prev.score >= next.score).toBe(true);
          if (prev.score === next.score) expect(prev.id < next.id).toBe(true);
        }
      })
    );
  });

  test('rank is one plus the count of strictly better scores', () => {
    assertProperty(
      'rank formula',
      fc.property(arbEntries, (entries) => {
        for (const entry of rankEntries(entries)) {
          const better = strictlyBetterCount(entries, entry.score);
          expect(entry.rank).toBe(better + 1);
        }
      })
    );
  });

  test('ranks never decrease down the list and ties share a rank', () => {
    assertProperty(
      'rank monotone',
      fc.property(arbEntries, (entries) => {
        const ranked = rankEntries(entries);
        for (let i = 1; i < ranked.length; i += 1) {
          const prev = present(ranked[i - 1], 'previous entry');
          const next = present(ranked[i], 'next entry');
          expect(next.rank >= prev.rank).toBe(true);
          if (next.score === prev.score) expect(next.rank).toBe(prev.rank);
        }
      })
    );
  });

  test('lower-is-better policy reverses the score order', () => {
    const ranked = rankEntries(
      [
        { id: 'a', score: 3 },
        { id: 'b', score: 1 },
        { id: 'c', score: 1 },
      ],
      { higherIsBetter: false }
    );
    expect(ranked.map((entry) => [entry.id, entry.rank])).toEqual([
      ['b', 1],
      ['c', 1],
      ['a', 3],
    ]);
  });
});

describe('topEntries', () => {
  test('a top-N cut is a prefix of the full ranking and reports the total', () => {
    assertProperty(
      'top prefix',
      fc.property(
        arbEntries,
        fc.integer({ min: 0, max: 14 }),
        (entries, count) => {
          const full = rankEntries(entries);
          const top = topEntries(entries, count);
          expect(top.entries).toEqual(full.slice(0, count));
          expect(top.total).toBe(entries.length);
        }
      )
    );
  });

  test('a player outside the cut keeps their true rank in the full ranking', () => {
    const entries = [
      { id: 'a', score: 9 },
      { id: 'b', score: 5 },
      { id: 'c', score: 5 },
      { id: 'd', score: 1 },
    ];
    expect(topEntries(entries, 2).entries.map((entry) => entry.id)).toEqual([
      'a',
      'b',
    ]);
    expect(rankEntries(entries).find((entry) => entry.id === 'd')?.rank).toBe(
      4
    );
  });
});
