import { afterEach, expect, test } from 'bun:test';
import { useOnlineNow } from '@libs/observatory-client-ts/use-online-now';
import type { OnlineNowEntry } from '@libs/observatory-shared-ts/online-now-query';
import { cleanup, render, screen, waitFor } from '@solidjs/testing-library';
import { scriptedEngine } from './observatory-engine-double';

afterEach(cleanup);

const BOB: OnlineNowEntry = {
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

const FRESH = {
  validatedAtMs: 1,
  ageMs: 0,
  sourceAsOfMs: null,
  status: 'fresh',
} as const;

function listed(sync: unknown) {
  return {
    availability: 'available',
    value: { entries: [BOB] },
    freshness: FRESH,
    sync,
    pendingWrites: 0,
  } as never;
}

function Probe(props: { readonly filter: 'everyone' | 'people' }) {
  const list = useOnlineNow(() => props.filter);
  return (
    <div>
      <p data-testid="names">
        {list
          .entries()
          ?.map((entry) => entry.username)
          .join(',') ?? 'unknown'}
      </p>
      <p data-testid="loading">{String(list.loading())}</p>
      <p data-testid="failed">{String(list.failed())}</p>
      <button type="button" data-testid="retry" onClick={() => list.retry()} />
    </div>
  );
}

function text(id: string) {
  return screen.getByTestId(id).textContent;
}

test('the list is unknown and loading until the device has answered, then shown with no network call of its own', async () => {
  const device = scriptedEngine({ availability: 'reading' });
  render(() => (
    <device.Provider>
      <Probe filter="people" />
    </device.Provider>
  ));
  await waitFor(() => expect(device.asked).toHaveLength(1));
  expect(device.asked[0]).toEqual({
    name: 'observatory.onlineNow',
    params: { filter: 'people' },
  });
  expect(text('names')).toBe('unknown');
  expect(text('loading')).toBe('true');
  device.answer(listed({ kind: 'synced' }));
  await waitFor(() => expect(text('names')).toBe('bob'));
  expect(text('loading')).toBe('false');
  expect(text('failed')).toBe('false');
});

test('a failed refresh keeps the last list and offers a retry through the engine', async () => {
  const device = scriptedEngine(listed({ kind: 'synced' }));
  render(() => (
    <device.Provider>
      <Probe filter="everyone" />
    </device.Provider>
  ));
  await waitFor(() => expect(text('names')).toBe('bob'));
  device.answer(listed({ kind: 'failed', reason: 'error' }));
  await waitFor(() => expect(text('failed')).toBe('true'));
  expect(text('names')).toBe('bob');
  screen.getByTestId('retry').click();
  await waitFor(() => expect(device.refreshed()).toBe(1));
  expect(device.mutated).toEqual([]);
});
