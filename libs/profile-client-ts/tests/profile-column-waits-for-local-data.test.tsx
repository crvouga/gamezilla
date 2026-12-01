import { afterEach, expect, test } from 'bun:test';
import { useProfileColumn } from '@libs/profile-client-ts/use-profile-column';
import { SyncEngineProvider } from '@pkgs/sync-engine-client-ts/sync-engine-context';
import type { SyncEngine } from '@pkgs/sync-engine-client-ts/sync-engine-port';
import { cleanup, render, screen, waitFor } from '@solidjs/testing-library';
import { flush } from 'solid-js';

afterEach(cleanup);

const PERSON = '08ec5255-3ed5-4d8c-9ad9-bd183cb34448';
const PROFILE_ROW = {
  id: PERSON,
  created_at: null,
  username: 'alice',
  username_changed_at: null,
  avatar_config: null,
  account_kind: 'synthetic',
};

function slowProfileRead() {
  let hydrated = false;
  let asked = false;
  const listeners = new Set<() => void>();
  const engine = {
    watch: () => {
      asked = true;
      return {
        getSnapshot: () => (hydrated ? [PROFILE_ROW] : []),
        getHydrated: () => hydrated,
        subscribe: (listener: () => void) => {
          listeners.add(listener);
          return () => listeners.delete(listener);
        },
      };
    },
  } as unknown as SyncEngine;
  return {
    engine,
    asked: () => asked,
    answer: () => {
      hydrated = true;
      for (const listener of listeners) listener();
      flush();
    },
  };
}

function Probe() {
  const username = useProfileColumn(() => PERSON, 'username');
  const kind = useProfileColumn(() => PERSON, 'accountKind');
  return (
    <>
      <p data-testid="username-loading">{String(username.isLoading())}</p>
      <p data-testid="username">{username.value() ?? 'none'}</p>
      <p data-testid="kind-loading">{String(kind.isLoading())}</p>
      <p data-testid="kind">{kind.value() ?? 'none'}</p>
    </>
  );
}

test('a profile column reports loading until the local profile row answers, then its value', async () => {
  const device = slowProfileRead();
  render(() => (
    <SyncEngineProvider value={device.engine}>
      <Probe />
    </SyncEngineProvider>
  ));
  await waitFor(() => expect(device.asked()).toBe(true));
  expect(screen.getByTestId('username-loading').textContent).toBe('true');
  expect(screen.getByTestId('kind-loading').textContent).toBe('true');
  device.answer();
  await waitFor(() =>
    expect(screen.getByTestId('username').textContent).toBe('alice')
  );
  expect(screen.getByTestId('username-loading').textContent).toBe('false');
  expect(screen.getByTestId('kind').textContent).toBe('synthetic');
  expect(screen.getByTestId('kind-loading').textContent).toBe('false');
});
