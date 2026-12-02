import { describe, expect, test } from 'bun:test';
import type { Sql } from '@pkgs/sql-root-shared-ts/sql';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { createQuery } from '@pkgs/sync-engine-client-ts/create-query';
// regression: sync-engine-self-export-skips-tsx
import {
  SyncEnginePaintGateProvider,
  SyncEngineProvider,
  useSyncEngine,
} from '@pkgs/sync-engine-client-ts/sync-engine-context';
import type { WatchSubscription } from '@pkgs/sync-engine-client-ts/sync-engine-port';
import type {
  SyncEngineStatus,
  SyncStatusListener,
} from '@pkgs/sync-engine-client-ts/sync-status';
import { render, screen } from '@solidjs/testing-library';
import { createSignal, For, flush } from 'solid-js';
import { unusedSyncEngine } from './unused-sync-engine';

type Row = { id: string };

type FakeWatch = WatchSubscription<readonly Row[]> & {
  emit: (rows: readonly Row[]) => void;
  listenerCount: () => number;
};

function createFakeWatch(): FakeWatch {
  let snapshot: readonly Row[] = [];
  let hydrated = false;
  const listeners = new Set<() => void>();
  return {
    getSnapshot: () => snapshot,
    getHydrated: () => hydrated,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    emit: (rows) => {
      snapshot = rows;
      hydrated = true;
      for (const listener of listeners) listener();
    },
    listenerCount: () => listeners.size,
  };
}

function createFakeEngine() {
  const watches = new Map<string, FakeWatch>();
  let online = true;
  const statusListeners = new Set<SyncStatusListener>();
  const status = (): SyncEngineStatus => ({
    connection: 'connected' as const,
    online,
    hasSynced: true,
    hasEverSynced: true,
    lastSyncedAtMs: null,
    lastError: null,
    upgradeRequired: false,
  });
  const watch = (query: Sql<Row>): WatchSubscription<readonly Row[]> => {
    const key = `${query.sql}|${JSON.stringify(query.values)}`;
    let subscription = watches.get(key);
    if (subscription === undefined) {
      subscription = createFakeWatch();
      watches.set(key, subscription);
    }
    return subscription;
  };
  const engine = Object.assign(
    unusedSyncEngine({
      status: {
        getSnapshot: status,
        subscribe: (listener: SyncStatusListener) => {
          statusListeners.add(listener);
          return () => {
            statusListeners.delete(listener);
          };
        },
      },
    }),
    { watch }
  );
  return {
    engine,
    watches,
    setOnline(next: boolean) {
      online = next;
      for (const listener of statusListeners) listener(status());
    },
  };
}

function Rows(props: { readonly owner: () => string }) {
  const result = createQuery(
    () => sql<Row>`SELECT id FROM notes WHERE owner_id = ${props.owner()}`
  );
  return (
    <div>
      <p data-testid="loading">{result.isLoading() ? 'loading' : 'ready'}</p>
      <ul>
        <For each={result.rows()}>{(row) => <li>{row.id}</li>}</For>
      </ul>
    </div>
  );
}

function Status() {
  const api = useSyncEngine();
  return (
    <p data-testid="status">
      {api.status().online ? 'online' : 'offline'}/
      {api.paintReady() ? 'paint' : 'hold'}
    </p>
  );
}

function renderStatusWithoutProvider(): void {
  render(() => <Status />);
}

describe('@pkgs/sync-engine/solid', () => {
  test('createQuery tracks the watch, re-subscribes when params change', () => {
    const fake = createFakeEngine();
    const [owner, setOwner] = createSignal('alice');
    render(() => (
      <SyncEngineProvider value={fake.engine}>
        <Rows owner={owner} />
      </SyncEngineProvider>
    ));

    expect(screen.getByTestId('loading')).toHaveTextContent('loading');
    expect(fake.watches.size).toBe(1);
    const [aliceWatch] = [...fake.watches.values()];
    if (aliceWatch === undefined) throw new Error('expected a watch');
    expect(aliceWatch.listenerCount()).toBe(1);

    aliceWatch.emit([{ id: 'n1' }, { id: 'n2' }]);
    flush();
    expect(screen.getByTestId('loading')).toHaveTextContent('ready');
    expect(screen.getAllByRole('listitem').map((li) => li.textContent)).toEqual(
      ['n1', 'n2']
    );

    setOwner('bob');
    flush();
    expect(fake.watches.size).toBe(2);
    expect(aliceWatch.listenerCount()).toBe(0);
    expect(screen.getByTestId('loading')).toHaveTextContent('loading');
    expect(screen.queryAllByRole('listitem')).toHaveLength(0);
  });

  test('useSyncEngine exposes reactive status and paint gate', () => {
    const fake = createFakeEngine();
    const [ready, setReady] = createSignal(false);
    render(() => (
      <SyncEngineProvider value={fake.engine}>
        <SyncEnginePaintGateProvider ready={ready}>
          <Status />
        </SyncEnginePaintGateProvider>
      </SyncEngineProvider>
    ));
    const status = screen.getByTestId('status');
    expect(status).toHaveTextContent('online/hold');
    fake.setOnline(false);
    setReady(true);
    flush();
    expect(status).toHaveTextContent('offline/paint');
  });

  test('hooks fail loudly outside the provider', () => {
    expect(renderStatusWithoutProvider).toThrow(
      'useSyncEngine: provider missing'
    );
  });
});
