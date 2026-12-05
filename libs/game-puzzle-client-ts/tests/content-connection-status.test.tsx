import { afterEach, expect, test } from 'bun:test';
import { ContentConnectionStatus } from '@libs/game-puzzle-client-ts/content-connection-status';
import { ContentConnectionStatusView } from '@libs/game-puzzle-client-ts/content-connection-status-view';
import { renderWithI18n } from '@pkgs/bun-test-solid-client-ts/render';
import { ClockProvider } from '@pkgs/clock-client-ts/solid';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { SyncEngineProvider } from '@pkgs/sync-engine-client-ts/sync-engine-context';
import type { SyncEngine } from '@pkgs/sync-engine-client-ts/sync-engine-port';
import {
  INITIAL_SYNC_STATUS,
  type SyncStatusListener,
} from '@pkgs/sync-engine-client-ts/sync-status';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { ThemeProvider } from '@pkgs/ui-root-client-ts/theme-context';
import { cleanup, screen } from '@solidjs/testing-library';
import type { JSX } from '@solidjs/web';
import { createSignal, flush } from 'solid-js';

afterEach(cleanup);

const PRESENCE_SETTLE_MS = 1000;

function createDevice() {
  const harness = createHarnessClock();
  return {
    settle: (): void => {
      flush();
      harness.clock.advance(PRESENCE_SETTLE_MS);
      flush();
    },
    Phone: (props: { readonly children: JSX.Element }): JSX.Element => (
      <ClockProvider clock={harness.clock} timers={harness.timers}>
        <ThemeProvider fixedLayout={{ width: 390, height: 757 }}>
          {props.children}
        </ThemeProvider>
      </ClockProvider>
    ),
  };
}

function unusedMember(): never {
  throw new Error('This notice does not use this sync engine member');
}

function createEngineStub(initial: typeof INITIAL_SYNC_STATUS) {
  let status = initial;
  const listeners = new Set<SyncStatusListener>();
  const reconnects = { count: 0 };
  const engine: SyncEngine = {
    db: {
      connect: unusedMember,
      disconnect: unusedMember,
      query: unusedMember,
      run: unusedMember,
      transaction: unusedMember,
      prepare: unusedMember,
    },
    watch: () => {
      throw new Error('This notice reads no rows');
    },
    openQuery: unusedMember,
    connect: async () => {
      reconnects.count += 1;
    },
    disconnect: unusedMember,
    clearLocalData: unusedMember,
    waitForFirstSync: unusedMember,
    refreshQueries: unusedMember,
    subscribeQuery: unusedMember,
    subscribeQueries: unusedMember,
    status: {
      getSnapshot: () => status,
      subscribe: (listener: SyncStatusListener) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
    },
    mutationOutcome: unusedMember,
    mutationFeedback: unusedMember,
    listRejections: unusedMember,
    unheardRefusals: unusedMember,
    pendingMutationCount: unusedMember,
    wakeUploads: unusedMember,
    notifyLocalMutation: unusedMember,
    ensurePush: unusedMember,
    openOperation: unusedMember,
    blobs: { put: unusedMember },
    cancelUnacceptedMutation: unusedMember,
    registerMutationDrain: unusedMember,
  };
  return {
    engine,
    reconnects,
    change: (next: Partial<typeof INITIAL_SYNC_STATUS>): void => {
      status = { ...status, ...next };
      for (const listener of listeners) listener(status);
      flush();
    },
  };
}

// regression: connection-blip-announces-unsynced-changes
test('a brief connection miss while online is not announced as unsynced changes', () => {
  const device = createDevice();
  const stub = createEngineStub({
    ...INITIAL_SYNC_STATUS,
    online: true,
    hasSynced: true,
    lastError: 'The connection is currently unavailable.',
  });
  renderWithI18n(() => (
    <device.Phone>
      <SyncEngineProvider value={stub.engine}>
        <ContentConnectionStatus>{null}</ContentConnectionStatus>
      </SyncEngineProvider>
    </device.Phone>
  ));
  device.settle();
  expect(
    screen.queryByText('Changes have not reached your other devices')
  ).toBeNull();
  expect(screen.queryByText('You are offline')).toBeNull();
});

test('going offline or hitting a sync error does not show floating banners over content', () => {
  // regression: offline-authoring-late-error-layout-shift
  const device = createDevice();
  const stub = createEngineStub({ ...INITIAL_SYNC_STATUS, online: false });
  renderWithI18n(() => (
    <device.Phone>
      <SyncEngineProvider value={stub.engine}>
        <ContentConnectionStatus>
          <Button title="Undo" dataSet={{ testid: 'content-undo' }} />
        </ContentConnectionStatus>
      </SyncEngineProvider>
    </device.Phone>
  ));
  device.settle();
  expect(screen.queryByTestId('content-offline')).toBeNull();
  expect(screen.queryByText('You are offline')).toBeNull();
  expect(
    screen.queryByText('Changes have not reached your other devices')
  ).toBeNull();
  expect(document.querySelector('[data-component="ToastStack"]')).toBeNull();

  stub.change({ lastError: '/api/query failed (500)' });
  device.settle();
  expect(screen.queryByTestId('content-offline')).toBeNull();
  expect(
    screen.queryByText('Changes have not reached your other devices')
  ).toBeNull();
  expect(screen.queryByText('/api/query failed (500)')).toBeNull();

  stub.change({ online: true, lastError: 'Failed to fetch' });
  device.settle();
  expect(
    screen.queryByText('Changes have not reached your other devices')
  ).toBeNull();
  expect(screen.queryByText('Failed to fetch')).toBeNull();
  expect(screen.queryByRole('region', { name: 'Alerts' })).toBeNull();
  expect(screen.getByTestId('content-undo')).toBeInTheDocument();
});

// regression: connection-notices-push-and-span-the-screen
test('connection changes never push or cover the screen with floating notices', () => {
  const device = createDevice();
  const [online, setOnline] = createSignal(true);
  const [lastError, setLastError] = createSignal<string | null>(null);
  renderWithI18n(() => (
    <device.Phone>
      <div data-testid="screen">
        <ContentConnectionStatusView
          online={online()}
          lastError={lastError()}
          onReconnect={() => {}}
        >
          <Button title="Undo" dataSet={{ testid: 'content-undo' }} />
        </ContentConnectionStatusView>
      </div>
    </device.Phone>
  ));
  const page = screen.getByTestId('screen');
  const flowBefore = page.innerHTML;
  setLastError('The connection is currently unavailable.');
  device.settle();
  expect(screen.queryByRole('region', { name: 'Alerts' })).toBeNull();
  expect(
    screen.queryByText('Changes have not reached your other devices')
  ).toBeNull();
  expect(page.innerHTML).toBe(flowBefore);
  setLastError(null);
  setOnline(false);
  device.settle();
  expect(screen.queryByTestId('content-offline')).toBeNull();
  expect(screen.queryByText('You are offline')).toBeNull();
  expect(page.innerHTML).toBe(flowBefore);
});

// regression: sokoban-reconnect-shifts-pack-overview
test('reconnecting after the first Sokoban puzzle keeps Pack overview in place without banners', () => {
  const device = createDevice();
  const [online, setOnline] = createSignal(false);
  renderWithI18n(() => (
    <device.Phone>
      <ContentConnectionStatusView
        online={online()}
        lastError={null}
        onReconnect={() => setOnline(true)}
      >
        <Button
          title="Pack overview"
          dataSet={{ testid: 'content-return-pack' }}
        />
      </ContentConnectionStatusView>
    </device.Phone>
  ));
  device.settle();
  const overview = screen.getByTestId('content-return-pack');
  expect(screen.queryByTestId('content-offline')).toBeNull();
  setOnline(true);
  device.settle();
  expect(screen.queryByTestId('content-offline')).toBeNull();
  expect(screen.getByTestId('content-return-pack')).toBe(overview);
});

test('puzzles still arriving add no wait beside the screen, however long the connection takes', () => {
  // regression: pack-screen-wait-beside-local-puzzles
  const device = createDevice();
  renderWithI18n(() => (
    <device.Phone>
      <ContentConnectionStatusView
        online
        lastError={null}
        onReconnect={() => {}}
      >
        {null}
      </ContentConnectionStatusView>
    </device.Phone>
  ));
  device.settle();
  expect(document.querySelector('[data-component="LoadingState"]')).toBeNull();
  expect(screen.queryByRole('status')).toBeNull();
});
