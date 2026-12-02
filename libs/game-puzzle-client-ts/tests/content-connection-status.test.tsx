import { expect, test } from 'bun:test';
import { ContentConnectionStatus } from '@libs/game-puzzle-client-ts/content-connection-status';
import { ContentConnectionStatusView } from '@libs/game-puzzle-client-ts/content-connection-status-view';
import { renderWithI18n } from '@pkgs/bun-test-solid-client-ts/render';
import { SyncEngineProvider } from '@pkgs/sync-engine-client-ts/sync-engine-context';
import type { SyncEngine } from '@pkgs/sync-engine-client-ts/sync-engine-port';
import {
  INITIAL_SYNC_STATUS,
  type SyncStatusListener,
} from '@pkgs/sync-engine-client-ts/sync-status';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { ThemeProvider } from '@pkgs/ui-root-client-ts/theme-context';
import { fireEvent } from '@solidjs/testing-library';
import { createSignal, flush } from 'solid-js';
import { syncEngineDouble } from './sync-engine-double';

test('a late failed request does not insert another panel above offline authoring', () => {
  // regression: offline-authoring-late-error-layout-shift
  let status = { ...INITIAL_SYNC_STATUS, online: false };
  const listeners = new Set<SyncStatusListener>();
  let reconnects = 0;
  const engine: SyncEngine = {
    ...syncEngineDouble(),
    watch: () => {
      throw new Error('This notice reads no rows');
    },
    connect: async () => {
      reconnects += 1;
    },
    status: {
      getSnapshot: () => status,
      subscribe: (listener: SyncStatusListener) => {
        listeners.add(listener);
        return () => {
          listeners.delete(listener);
        };
      },
    },
  };
  const view = renderWithI18n(() => (
    <ThemeProvider>
      <SyncEngineProvider value={engine}>
        <ContentConnectionStatus loading={false}>
          {null}
        </ContentConnectionStatus>
      </SyncEngineProvider>
    </ThemeProvider>
  ));
  const offline = view.getByTestId('content-offline');
  const parent = offline.parentElement;
  const panelsBefore = parent?.childElementCount;
  status = { ...status, lastError: 'Failed to fetch' };
  for (const listener of listeners) listener(status);
  flush();
  expect(parent?.childElementCount).toBe(panelsBefore);
  expect(
    view.queryByText('Changes have not reached your other devices')
  ).toBeNull();
  expect(view.getByTestId('content-offline')).toBe(offline);
  fireEvent.click(view.getByRole('button', { name: 'Reconnect' }));
  expect(reconnects).toBe(1);
  status = { ...status, online: true };
  for (const listener of listeners) listener(status);
  flush();
  expect(
    view.getByText('Changes have not reached your other devices')
  ).toBeInTheDocument();
  expect(view.getByText('Failed to fetch')).toBeInTheDocument();
});

// regression: sokoban-reconnect-shifts-pack-overview
test('reconnecting after the first Sokoban puzzle keeps Pack overview ahead of changing notices', () => {
  const [online, setOnline] = createSignal(false);
  const [loading, setLoading] = createSignal(false);
  const view = renderWithI18n(() => (
    <ThemeProvider fixedLayout={{ width: 390, height: 757 }}>
      <ContentConnectionStatusView
        loading={loading()}
        online={online()}
        lastError={null}
        onReconnect={() => {
          setOnline(true);
          setLoading(true);
        }}
      >
        <Button
          title="Pack overview"
          dataSet={{ testid: 'content-return-pack' }}
        />
      </ContentConnectionStatusView>
    </ThemeProvider>
  ));
  const overview = view.getByTestId('content-return-pack');
  const followsOverview = (notice: HTMLElement) =>
    overview.compareDocumentPosition(notice) & Node.DOCUMENT_POSITION_FOLLOWING;
  expect(followsOverview(view.getByTestId('content-offline'))).toBeTruthy();
  fireEvent.click(view.getByRole('button', { name: 'Reconnect' }));
  flush();
  expect(
    followsOverview(view.getByText('Loading requested puzzles…'))
  ).toBeTruthy();
  setLoading(false);
  flush();
  expect(view.queryByText('Loading requested puzzles…')).toBeNull();
  expect(view.getByTestId('content-return-pack')).toBe(overview);
});

test('requested puzzles still arriving are the shared loading state, not caption text', () => {
  const view = renderWithI18n(() => (
    <ThemeProvider fixedLayout={{ width: 390, height: 757 }}>
      <ContentConnectionStatusView
        loading
        online
        lastError={null}
        onReconnect={() => {}}
      >
        {null}
      </ContentConnectionStatusView>
    </ThemeProvider>
  ));
  const caption = view.getByText('Loading requested puzzles…');
  expect(caption.closest('[data-component="LoadingState"]')).not.toBeNull();
});
