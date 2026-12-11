import { expect, test } from 'bun:test';
import { ModerationProvider } from '@libs/moderation-client-ts/moderation-context';
import { shippedModerationRules } from '@libs/moderation-shared-ts/moderation-rules';
import { preloadSpaceCards } from '@libs/spaces-client-ts/space-card-details';
import { SpaceOpenRoomsStoreProvider } from '@libs/spaces-client-ts/space-open-rooms-store';
import { SpacesLobbyView } from '@libs/spaces-client-ts/spaces-lobby-view';
import { useSpacesLobby } from '@libs/spaces-client-ts/use-spaces-lobby';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import { i18n } from '@lingui/core';
import { ClockProvider } from '@pkgs/clock-client-ts/solid';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { I18nProvider } from '@pkgs/lingui-solid-client-ts/runtime';
import { assertProperty } from '@pkgs/property-shared-ts/assert-property';
import { SecureStorageStoreProvider } from '@pkgs/secure-storage-root-client-ts/solid';
import { SecureStorageStore } from '@pkgs/secure-storage-root-shared-ts/secure-storage-store';
import type { Sql } from '@pkgs/sql-root-shared-ts/sql';
import { SyncEngineProvider } from '@pkgs/sync-engine-client-ts/sync-engine-context';
import type { SyncEngine } from '@pkgs/sync-engine-client-ts/sync-engine-port';
import { INITIAL_SYNC_STATUS } from '@pkgs/sync-engine-client-ts/sync-status';
import { ThemeProvider } from '@pkgs/ui-root-client-ts/theme-context';
import { IdProvider } from '@pkgs/uuid-client-ts/solid';
import { render, screen } from '@solidjs/testing-library';
import fc from 'fast-check';
import { flush } from 'solid-js';
import {
  answeredEmpty,
  settledQuerySubscription,
  syncEngineDouble,
  watchRows,
} from './sync-engine-double';

type LobbyRead = 'hosted' | 'list' | 'other';

function lobbyRead(query: Sql<unknown>): LobbyRead {
  if (/AS hosted\b/.test(query.sql)) return 'hosted';
  if (query.sql.includes('AS hosted_by_viewer')) return 'list';
  return 'other';
}

type ReadState = {
  rows: readonly Record<string, unknown>[];
  hydrated: boolean;
};

function Lobby() {
  const lobby = useSpacesLobby();
  return (
    <SpacesLobbyView
      status={lobby.status()}
      hostedCount={lobby.hostedCount()}
      spaces={lobby.spaces()}
      onOpenSpace={() => undefined}
    />
  );
}

type LobbyReads = Record<LobbyRead, ReadState>;

function lobbyEngine(
  reads: LobbyReads,
  listeners: Set<() => void>
): SyncEngine {
  return syncEngineDouble({
    watch: watchRows((query) => {
      const read = lobbyRead(query);
      return {
        rows: () => reads[read].rows,
        hydrated: () => reads[read].hydrated,
        subscribe: (listener) => {
          listeners.add(listener);
          return () => listeners.delete(listener);
        },
      };
    }),
    mutationFeedback: () => answeredEmpty(),
    subscribeQuery: settledQuerySubscription,
    status: {
      getSnapshot: () => ({
        ...INITIAL_SYNC_STATUS,
        hasEverSynced: true,
        online: true,
      }),
      subscribe: () => () => undefined,
    },
  });
}

function mountLobby() {
  const reads: LobbyReads = {
    hosted: { rows: [], hydrated: false },
    list: { rows: [], hydrated: false },
    other: { rows: [], hydrated: true },
  };
  const listeners = new Set<() => void>();
  const engine = lobbyEngine(reads, listeners);
  const store = new SecureStorageStore({
    getItem: () => Promise.resolve('3fc88d81-b940-4129-a060-8c92b90421b2'),
    setItem: () => Promise.resolve(),
    deleteItem: () => Promise.resolve(),
  });
  const time = createHarnessClock();
  const view = render(() => (
    <I18nProvider i18n={i18n}>
      <ThemeProvider>
        <IdProvider
          createId={() => '22222222-2222-4222-8222-222222222222'}
          random={() => 0.5}
        >
          <SecureStorageStoreProvider value={store}>
            <SyncEngineProvider value={engine}>
              <ModerationProvider rules={shippedModerationRules()}>
                <ClockProvider clock={time.clock} timers={time.timers}>
                  <SpaceOpenRoomsStoreProvider>
                    <Lobby />
                  </SpaceOpenRoomsStoreProvider>
                </ClockProvider>
              </ModerationProvider>
            </SyncEngineProvider>
          </SecureStorageStoreProvider>
        </IdProvider>
      </ThemeProvider>
    </I18nProvider>
  ));
  const answer = (
    read: LobbyRead,
    rows: readonly Record<string, unknown>[]
  ): void => {
    reads[read] = { rows, hydrated: true };
    for (const listener of listeners) listener();
    flush();
  };
  return {
    dispose: () => view.unmount(),
    answerHosted: (count: number) => answer('hosted', [{ hosted: count }]),
    answerHostedCard: () =>
      answer('list', [{ id: 'space-host-1', hosted_by_viewer: 1 }]),
    answerListEmpty: () => answer('list', []),
  };
}

function hostingCountText(count: number): string | null {
  if (count === 0) return null;
  return count === 1 ? 'Hosting 1 space' : `Hosting ${String(count)} spaces`;
}

async function identityResolved(): Promise<void> {
  for (let turn = 0; turn < 10; turn += 1) await Promise.resolve();
  await preloadSpaceCards();
  flush();
}

function emptyLobbyShown(): boolean {
  return screen.queryByText('No spaces yet') !== null;
}

// regression: journey-hosting-count-hydration-race
test('the lobby answers only after its hosted-space count has hydrated', async () => {
  const lobby = mountLobby();
  await identityResolved();
  lobby.answerListEmpty();
  expect(screen.queryByTestId(Handles.spacesListReady)).toBeNull();
  lobby.answerHosted(1);
  expect(screen.getByTestId(Handles.spacesListReady)).toBeVisible();
  expect(screen.getByTestId(Handles.spacesHostingCount)).toHaveTextContent(
    'Hosting 1 space'
  );
  lobby.answerHosted(0);
  expect(screen.getByTestId(Handles.spacesListReady)).toBeVisible();
  expect(screen.queryByTestId(Handles.spacesHostingCount)).toBeNull();
  lobby.dispose();
});

// regression: lobby-empty-while-loading
test('the lobby never says there are no spaces before its list has answered', async () => {
  const lobby = mountLobby();
  await identityResolved();
  lobby.answerHosted(0);
  expect(emptyLobbyShown()).toBe(false);
  expect(screen.queryByTestId(Handles.spacesListReady)).toBeNull();
  lobby.answerListEmpty();
  expect(screen.getByTestId(Handles.spacesListReady)).toBeVisible();
  expect(emptyLobbyShown()).toBe(true);
  lobby.dispose();
});

test('an answered lobby reflects every hosting count, including zero', async () => {
  await assertProperty(
    'hydration distinguishes unknown hosting from an answered count',
    fc.asyncProperty(fc.nat(100), async (count) => {
      const lobby = mountLobby();
      try {
        await identityResolved();
        lobby.answerListEmpty();
        expect(screen.queryByTestId(Handles.spacesListReady)).toBeNull();
        lobby.answerHosted(count);
        expect(screen.getByTestId(Handles.spacesListReady)).toBeVisible();
        const hosting = screen.queryByTestId(Handles.spacesHostingCount);
        expect(hosting?.textContent ?? null).toBe(hostingCountText(count));
      } finally {
        lobby.dispose();
      }
    })
  );
});

// regression: hosted-space-moves-at-boot
test('the first hosted card says Open while its detail reads are still empty', async () => {
  const lobby = mountLobby();
  try {
    await identityResolved();
    lobby.answerHosted(1);
    lobby.answerHostedCard();
    expect(screen.getByText('Open')).toBeVisible();
    expect(screen.queryByText('Shared with you')).toBeNull();
  } finally {
    lobby.dispose();
  }
});
