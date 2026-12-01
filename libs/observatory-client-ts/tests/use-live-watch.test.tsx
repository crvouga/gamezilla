import { afterEach, expect, test } from 'bun:test';
import {
  KEEP_WATCHING_MS,
  useLiveWatch,
} from '@libs/observatory-client-ts/use-live-watch';
import { LIVE_WATCH_LEASE_MS } from '@libs/observatory-shared-ts/live-session';
import type { OnlineNowEntry } from '@libs/observatory-shared-ts/online-now-query';
import { cleanup, render, screen, waitFor } from '@solidjs/testing-library';
import { flush } from 'solid-js';
import { scriptedEngine } from './observatory-engine-double';

afterEach(cleanup);

const SESSION = '5b0e7c2a-0000-4000-8000-0000000000a1';

const BOB: OnlineNowEntry = {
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
};

const FRESH = {
  validatedAtMs: 1,
  ageMs: 0,
  sourceAsOfMs: null,
  status: 'fresh',
} as const;

function session(value: unknown) {
  return {
    availability: 'available',
    value,
    freshness: FRESH,
    sync: { kind: 'synced' },
    pendingWrites: 0,
  } as never;
}

function Probe() {
  const watch = useLiveWatch(() => SESSION);
  return (
    <div>
      <p data-testid="state">{watch.state().kind}</p>
      <button type="button" data-testid="retry" onClick={() => watch.retry()} />
    </div>
  );
}

function state() {
  return screen.getByTestId('state').textContent;
}

const WATCHES = {
  name: 'observatory.watchLiveSession',
  args: { sessionId: SESSION },
};

test('opening the screen asks for the session and starts the watch, never fetching itself', async () => {
  const device = scriptedEngine({ availability: 'reading' });
  render(() => (
    <device.Provider>
      <Probe />
    </device.Provider>
  ));
  await waitFor(() => expect(device.mutated).toEqual([WATCHES]));
  expect(device.asked).toEqual([
    { name: 'observatory.liveSession', params: { sessionId: SESSION } },
  ]);
  expect(state()).toBe('loading');
});

test('the lease is renewed on the injected clock only while someone is shown, and never beyond the lease', async () => {
  expect(KEEP_WATCHING_MS).toBeLessThan(LIVE_WATCH_LEASE_MS);
  const device = scriptedEngine({ availability: 'reading' });
  render(() => (
    <device.Provider>
      <Probe />
    </device.Provider>
  ));
  await waitFor(() => expect(device.mutated).toHaveLength(1));
  device.clock.clock.advance(KEEP_WATCHING_MS * 3);
  expect(device.mutated).toHaveLength(1);
  device.answer(session({ online: true, entry: BOB, frame: null }));
  await waitFor(() => expect(state()).toBe('watching'));
  device.clock.clock.advance(KEEP_WATCHING_MS);
  flush();
  await waitFor(() => expect(device.mutated).toHaveLength(2));
  device.clock.clock.advance(KEEP_WATCHING_MS);
  await waitFor(() => expect(device.mutated).toHaveLength(3));
  device.answer(session({ online: false }));
  await waitFor(() => expect(state()).toBe('offline'));
  device.clock.clock.advance(KEEP_WATCHING_MS * 3);
  expect(device.mutated).toHaveLength(3);
});

test('a watch the device refuses shows the failure with a retry that asks again', async () => {
  const device = scriptedEngine({ availability: 'reading' });
  device.refuseWrites();
  render(() => (
    <device.Provider>
      <Probe />
    </device.Provider>
  ));
  await waitFor(() => expect(state()).toBe('failed'));
  screen.getByTestId('retry').click();
  await waitFor(() => expect(device.mutated).toHaveLength(2));
  expect(device.refreshed()).toBe(1);
});
