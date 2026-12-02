import { expect, test } from 'bun:test';
import {
  LIVE_FRAME_INTERVAL_MS,
  LIVE_WATCH_LEASE_MS,
  OBSERVATORY_FRAME_SOURCE,
  OBSERVATORY_TOPIC,
} from '@libs/observatory-shared-ts/live-session';
import {
  liveSession,
  liveSessionResultSchema,
} from '@libs/observatory-shared-ts/live-session-query';
import {
  OBSERVATORY_OPERATIONS,
  watchLiveSession,
} from '@libs/observatory-shared-ts/observatory-operations';
import {
  ONLINE_NOW_LIMIT,
  onlineNow,
  onlineNowEntrySchema,
  onlineNowResultSchema,
} from '@libs/observatory-shared-ts/online-now-query';
import { OBSERVATORY_SUB } from '@libs/observatory-shared-ts/sub';

const SESSION = '5b0e7c2a-0000-4000-8000-0000000000a1';

const ENTRY = {
  sessionId: SESSION,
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
} as const;

test('online now is asked for one filter and answers entries bounded by the list limit', async () => {
  expect(onlineNow.name).toBe('observatory.onlineNow');
  expect(onlineNow.sampleParams).toEqual({ filter: 'everyone' });
  expect(onlineNowEntrySchema.safeParse(ENTRY).success).toBe(true);
  expect(
    onlineNowResultSchema.safeParse({
      entries: Array.from({ length: ONLINE_NOW_LIMIT + 1 }, () => ENTRY),
    }).success
  ).toBe(false);
  const asked = await onlineNow.params['~standard'].validate({
    filter: 'nobody',
  });
  expect(asked.issues).toBeDefined();
});

test('a live session is either not online or online with who they are and maybe a screen', () => {
  expect(liveSessionResultSchema.safeParse({ online: false }).success).toBe(
    true
  );
  const frame = { html: '<p>Spaces</p>', capturedAtMs: 1 };
  for (const shown of [frame, null])
    expect(
      liveSessionResultSchema.safeParse({
        online: true,
        entry: ENTRY,
        frame: shown,
      }).success
    ).toBe(true);
  expect(
    liveSessionResultSchema.safeParse({ online: true, frame }).success
  ).toBe(false);
});

test('the watch screen is woken by presence and by screen changes, and refreshes as fast as frames arrive', () => {
  expect(liveSession.staleAfterMs).toBe(LIVE_FRAME_INTERVAL_MS);
  expect(liveSession.sources).toEqual([OBSERVATORY_FRAME_SOURCE]);
  expect(onlineNow.sources).toEqual([]);
  const ctx = { actorId: 'operator' };
  expect(onlineNow.entryChannel).not.toBe(false);
  expect(
    typeof onlineNow.entryChannel === 'function'
      ? onlineNow.entryChannel({ filter: 'everyone' }, ctx)
      : []
  ).toEqual([OBSERVATORY_TOPIC]);
  expect(
    typeof liveSession.entryChannel === 'function'
      ? liveSession.entryChannel({ sessionId: SESSION }, ctx)
      : []
  ).toEqual([OBSERVATORY_TOPIC]);
});

test('watching is a server operation that needs a connection and expires before its lease would be stale', async () => {
  expect(watchLiveSession.name).toBe('observatory.watchLiveSession');
  expect(watchLiveSession.execution).toBe('server');
  expect(watchLiveSession.requiresOnline).toBe(true);
  expect(watchLiveSession.expiresAfterMs).toBeLessThanOrEqual(
    2 * LIVE_WATCH_LEASE_MS
  );
  const refused = await watchLiveSession.args['~standard'].validate({
    sessionId: 'not-a-session',
  });
  expect(refused.issues).toBeDefined();
});

test('the observatory sub registers both reads and the watch operation', async () => {
  expect(OBSERVATORY_SUB.queries.map((query) => query.name)).toEqual([
    'myLiveWatches',
    'observatory.onlineNow',
    'observatory.liveSession',
  ]);
  expect(await OBSERVATORY_SUB.mutations()).toEqual([
    ...OBSERVATORY_OPERATIONS,
  ]);
});
