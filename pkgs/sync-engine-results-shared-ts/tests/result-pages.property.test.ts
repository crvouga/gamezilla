import { describe, expect, test } from 'bun:test';
import { assertProperty } from '@pkgs/property-shared-ts/assert-property';
import type {
  PagedFeed,
  PageSnapshot,
} from '@pkgs/sync-engine-results-shared-ts/result-pages';
import {
  appendPage,
  decodeCursor,
  encodeCursor,
  pageOf,
  snapshotTokenOf,
} from '@pkgs/sync-engine-results-shared-ts/result-pages';
import fc from 'fast-check';

const arbItems = fc.array(fc.string({ maxLength: 5 }), { maxLength: 30 });
const arbSize = fc.integer({ min: 1, max: 7 });

function walk(items: readonly string[], size: number) {
  const snapshot = snapshotTokenOf(items);
  let feed: PagedFeed<string> | null = null;
  let cursor: string | null = null;
  for (let guard = 0; guard < 100; guard += 1) {
    const page: PageSnapshot<string> = pageOf({
      items,
      snapshot,
      cursor,
      size,
    });
    feed = appendPage(feed, page);
    if (feed === null || feed.next === null) break;
    cursor = feed.next;
  }
  return feed;
}

describe('cursors', () => {
  test('encode and decode round-trip', () => {
    assertProperty(
      'cursor round trip',
      fc.property(
        fc
          .string({ minLength: 1, maxLength: 12 })
          .filter((s) => !s.includes('.')),
        fc.nat(10_000),
        (snapshot, offset) => {
          expect(decodeCursor(encodeCursor({ snapshot, offset }))).toEqual({
            snapshot,
            offset,
          });
        }
      )
    );
  });

  test('malformed cursors decode to null', () => {
    for (const bad of ['', 'abc', '.5', 'x.-1', 'x.NaN'])
      expect(decodeCursor(bad)).toBeNull();
  });
});

describe('paging', () => {
  test('walking a stable list reproduces it exactly', () => {
    assertProperty(
      'stable walk',
      fc.property(arbItems, arbSize, (items, size) => {
        const feed = walk(items, size);
        expect(feed?.items).toEqual(items);
        expect(feed?.next).toBeNull();
      })
    );
  });

  test('a changed list restarts an old cursor and never mixes snapshots', () => {
    assertProperty(
      'restart on change',
      fc.property(
        arbItems,
        fc.string({ minLength: 1, maxLength: 4 }),
        arbSize,
        (items, extra, size) => {
          fc.pre(items.length > size);
          const before = snapshotTokenOf(items);
          const first = pageOf({ items, snapshot: before, cursor: null, size });
          if (first.kind !== 'page' || first.next === null)
            throw new Error('expected a next cursor');
          const changed = [extra, ...items];
          const after = snapshotTokenOf(changed);
          fc.pre(after !== before);
          const second = pageOf({
            items: changed,
            snapshot: after,
            cursor: first.next,
            size,
          });
          expect(second).toEqual({ kind: 'restart', snapshot: after });
          const feed = appendPage(null, first);
          expect(appendPage(feed, second)).toBeNull();
        }
      )
    );
  });
});

describe('feed assembly', () => {
  test('appending a page from another snapshot returns null', () => {
    const feed = appendPage(null, {
      kind: 'page',
      snapshot: 's1',
      items: ['a'],
      next: 's1.1',
    });
    expect(
      appendPage(feed, {
        kind: 'page',
        snapshot: 's2',
        items: ['b'],
        next: null,
      })
    ).toBeNull();
    expect(appendPage(feed, { kind: 'restart', snapshot: 's1' })).toBeNull();
    expect(
      appendPage(feed, {
        kind: 'page',
        snapshot: 's1',
        items: ['b'],
        next: null,
      })
    ).toEqual({ snapshot: 's1', items: ['a', 'b'], next: null });
  });

  test('a malformed cursor restarts', () => {
    expect(
      pageOf({ items: ['a'], snapshot: 's', cursor: 'garbage', size: 1 })
    ).toEqual({ kind: 'restart', snapshot: 's' });
  });

  test('snapshot tokens differ for different lists and agree for equal ones', () => {
    assertProperty(
      'token identity',
      fc.property(arbItems, arbItems, (a, b) => {
        expect(snapshotTokenOf([...a])).toBe(snapshotTokenOf(a));
        if (JSON.stringify(a) !== JSON.stringify(b))
          expect(snapshotTokenOf(a)).not.toBe(snapshotTokenOf(b));
      })
    );
  });
});
