import { describe, expect, test } from 'bun:test';
import { observedRead } from '@libs/observatory-client-ts/observed-read';
import type {
  QueryState,
  SyncState,
} from '@pkgs/sync-engine-snapshots-client-ts/query-state';

const FRESH = {
  validatedAtMs: 1,
  ageMs: 0,
  sourceAsOfMs: null,
  status: 'fresh',
} as const;

function available(sync: SyncState): QueryState<string> {
  return {
    availability: 'available',
    value: 'list',
    freshness: FRESH,
    sync,
    pendingWrites: 0,
  };
}

describe('a screen never shows an empty or default list before the device answers', () => {
  test('reading is loading, with nothing to show', () => {
    expect(observedRead<string>({ availability: 'reading' })).toEqual({
      value: undefined,
      loading: true,
      failed: false,
    });
  });

  test.each([
    [{ kind: 'synced' }, true, false],
    [{ kind: 'refreshing' }, true, false],
    [{ kind: 'offline' }, false, true],
    [{ kind: 'retrying', retryAfterMs: 1_000 }, false, true],
    [{ kind: 'failed', reason: 'error' }, false, true],
  ] as const)(
    'never downloaded and %o is loading=%s failed=%s',
    (sync, loading, failed) => {
      expect(
        observedRead<string>({ availability: 'not_downloaded', sync })
      ).toEqual({ value: undefined, loading, failed });
    }
  );

  test('a denied read has nothing to show and offers a retry', () => {
    expect(observedRead<string>({ availability: 'denied' })).toEqual({
      value: undefined,
      loading: false,
      failed: true,
    });
  });
});

describe('a downloaded list stays on screen whatever the connection does', () => {
  test.each([
    [{ kind: 'synced' }, false, false],
    [{ kind: 'refreshing' }, true, false],
    [{ kind: 'offline' }, false, true],
    [{ kind: 'retrying', retryAfterMs: 1_000 }, false, true],
    [{ kind: 'failed', reason: 'error' }, false, true],
  ] as const)(
    '%o keeps the value with loading=%s failed=%s',
    (sync, loading, failed) => {
      expect(observedRead(available(sync))).toEqual({
        value: 'list',
        loading,
        failed,
      });
    }
  );
});
