import { expect, test } from 'bun:test';
import {
  matchRegion,
  matchRegionPair,
} from '@libs/game-matchmaking-client-ts/profile-match-region';
import type {
  QueryState,
  SyncState,
} from '@pkgs/sync-engine-snapshots-client-ts/query-state';

const synced: SyncState = { kind: 'synced' };

function available<V>(value: V, sync: SyncState = synced): QueryState<V> {
  return {
    availability: 'available',
    value,
    freshness: {
      validatedAtMs: 1_000,
      ageMs: 5,
      sourceAsOfMs: null,
      status: 'fresh',
    },
    sync,
    pendingWrites: 0,
  };
}

test('a zero or empty value is content, never absence', () => {
  expect(matchRegion(available(0), (n) => n)).toEqual({
    kind: 'ready',
    values: 0,
    notice: null,
  });
  expect(matchRegion(available([]), (rows) => rows.length)).toMatchObject({
    kind: 'ready',
    values: 0,
  });
});

test('a pair is ready only when both reads are, and reads that are pending decide the region in a fixed order', () => {
  const reading: QueryState<number> = { availability: 'reading' };
  const missing: QueryState<number> = {
    availability: 'not_downloaded',
    sync: { kind: 'offline' },
  };
  const denied: QueryState<number> = { availability: 'denied' };
  const both = (a: QueryState<number>, b: QueryState<number>) =>
    matchRegionPair(a, b, (x, y) => x + y).kind;
  expect(both(available(1), reading)).toBe('reading');
  expect(both(missing, reading)).toBe('reading');
  expect(both(denied, missing)).toBe('denied');
  expect(both(available(1), missing)).toBe('not_downloaded');
  expect(both(available(1), available(2))).toBe('ready');
});

test('what is missing says whether it is downloading, offline or failed', () => {
  const missing = (sync: SyncState): QueryState<number> => ({
    availability: 'not_downloaded',
    sync,
  });
  const syncOf = (sync: SyncState) => {
    const region = matchRegion(missing(sync), (n) => n);
    return region.kind === 'not_downloaded' ? region.sync : region.kind;
  };
  expect(syncOf({ kind: 'refreshing' })).toBe('downloading');
  expect(syncOf({ kind: 'offline' })).toBe('offline');
  expect(syncOf({ kind: 'failed', reason: 'error' })).toBe('failed');
});

test('saved content stays and says it is offline or could not refresh, dated by its oldest read', () => {
  const offline = matchRegionPair(
    available(1, { kind: 'offline' }),
    available(2),
    (a, b) => a + b
  );
  expect(offline).toMatchObject({
    kind: 'ready',
    values: 3,
    notice: { kind: 'offline', validatedAt: '1970-01-01T00:00:01.000Z' },
  });
  expect(
    matchRegion(available(1, { kind: 'failed', reason: 'error' }), (n) => n)
  ).toMatchObject({ notice: { kind: 'failed' } });
  expect(
    matchRegion(available(1, { kind: 'refreshing' }), (n) => n)
  ).toMatchObject({ notice: null });
});
