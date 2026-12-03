import { describe, expect, test } from 'bun:test';
import { liveWatchState } from '@libs/observatory-client-ts/live-watch-state';
import type { OnlineNowEntry } from '@libs/observatory-shared-ts/online-now-query';

const ENTRY: OnlineNowEntry = {
  sessionId: '5b0e7c2a-0000-4000-8000-0000000000a1',
  kind: 'person',
  syntheticUserId: null,
  paused: false,
  username: 'bob',
  avatarConfig: null,
  accountId: 'acc-bob',
  place: 'spaces',
  activity: 'browsing',
  game: null,
  heartbeatAtMs: 1,
};

const NOTHING = { value: undefined, loading: true, failed: false } as const;

describe('watching live, what the screen shows', () => {
  test('it opens loading, not ended', () => {
    expect(
      liveWatchState({ read: NOTHING, attempt: 'none', lastUsername: null })
    ).toEqual({ kind: 'loading' });
  });

  test.each([
    [{ ...NOTHING, loading: false, failed: true }, 'none'],
    [NOTHING, 'refused'],
  ] as const)(
    'a read or a watch that failed with nothing shown is failed',
    (read, attempt) => {
      expect(liveWatchState({ read, attempt, lastUsername: null })).toEqual({
        kind: 'failed',
      });
    }
  );

  test('their screen is shown beside who they are', () => {
    const frame = { html: '<p>Spaces</p>', capturedAtMs: 5 };
    expect(
      liveWatchState({
        read: {
          value: { online: true, entry: ENTRY, frame },
          loading: false,
          failed: false,
        },
        attempt: 'working',
        lastUsername: null,
      })
    ).toEqual({ kind: 'watching', entry: ENTRY, frame });
  });

  test('a failure never hides a picture already shown', () => {
    expect(
      liveWatchState({
        read: {
          value: { online: true, entry: ENTRY, frame: null },
          loading: false,
          failed: true,
        },
        attempt: 'refused',
        lastUsername: null,
      }).kind
    ).toBe('watching');
  });

  test('when they leave, the screen names who was watched', () => {
    expect(
      liveWatchState({
        read: { value: { online: false }, loading: false, failed: false },
        attempt: 'working',
        lastUsername: 'bob',
      })
    ).toEqual({ kind: 'offline', username: 'bob' });
  });
});
