import { describe, expect, test } from 'bun:test';
import { populationReadOf } from '@libs/synthetic-population-client-ts/population-read';
import type {
  QueryState,
  SyncState,
} from '@pkgs/sync-engine-snapshots-client-ts/query-state';

const FRESH = {
  validatedAtMs: 0,
  ageMs: 0,
  sourceAsOfMs: null,
  status: 'fresh',
} as const;

function available(sync: SyncState): QueryState<string> {
  return {
    availability: 'available',
    value: 'rows',
    freshness: FRESH,
    sync,
    pendingWrites: 0,
  };
}

describe('a Synthetic Population screen reads one query state', () => {
  test('before local storage answers it is loading, never empty or failed', () => {
    expect(populationReadOf({ availability: 'reading' })).toEqual({
      value: undefined,
      loading: true,
      failed: false,
    });
  });

  test('a first download in progress is loading', () => {
    for (const kind of ['synced', 'refreshing'] as const)
      expect(
        populationReadOf({ availability: 'not_downloaded', sync: { kind } })
      ).toMatchObject({ loading: true, failed: false });
  });

  test('a first download that cannot happen is a failure with a retry, not a wait', () => {
    const stuck: SyncState[] = [
      { kind: 'offline' },
      { kind: 'retrying', retryAfterMs: 5_000 },
      { kind: 'failed', reason: 'error' },
    ];
    for (const sync of stuck)
      expect(
        populationReadOf({ availability: 'not_downloaded', sync })
      ).toMatchObject({ loading: false, failed: true });
  });

  test('a denied read is a failure and shows nothing', () => {
    expect(populationReadOf({ availability: 'denied' })).toEqual({
      value: undefined,
      loading: false,
      failed: true,
    });
  });

  test('an available value stays in view while it refreshes or goes offline', () => {
    expect(populationReadOf(available({ kind: 'refreshing' }))).toEqual({
      value: 'rows',
      loading: true,
      failed: false,
    });
    expect(populationReadOf(available({ kind: 'offline' }))).toEqual({
      value: 'rows',
      loading: false,
      failed: false,
    });
  });

  test('a failed refresh keeps the last value and reports the failure', () => {
    expect(
      populationReadOf(available({ kind: 'failed', reason: 'error' }))
    ).toEqual({ value: 'rows', loading: false, failed: true });
  });
});
