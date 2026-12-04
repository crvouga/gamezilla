import type { Sql } from '@pkgs/sql-root-shared-ts/sql';
import { SyncEngineProvider } from '@pkgs/sync-engine-client-ts/sync-engine-context';
import { INITIAL_SYNC_STATUS } from '@pkgs/sync-engine-client-ts/sync-status';
import type { JSX } from '@solidjs/web';
import { flush } from 'solid-js';
import { fakeSyncEngine } from './fake-sync-engine';

type Row = Record<string, unknown>;

export function slowLocalEngine(answers: (query: Sql<Row>) => readonly Row[]) {
  let hydrated = false;
  const listeners = new Set<() => void>();
  const engine = Object.assign(
    fakeSyncEngine({
      subscribeQuery: () => ({
        unsubscribe: () => undefined,
        waitForFirstSync: async () => undefined,
      }),
      status: {
        getSnapshot: () => INITIAL_SYNC_STATUS,
        subscribe: () => () => undefined,
      },
    }),
    {
      watch: (query: Sql<Row>) => ({
        getSnapshot: () => (hydrated ? answers(query) : []),
        getHydrated: () => hydrated,
        subscribe: (listener: () => void) => {
          listeners.add(listener);
          return () => listeners.delete(listener);
        },
      }),
    }
  );
  return {
    Provider: (props: { readonly children: JSX.Element }): JSX.Element => (
      <SyncEngineProvider value={engine}>{props.children}</SyncEngineProvider>
    ),
    answer: (): void => {
      hydrated = true;
      for (const listener of listeners) listener();
      flush();
    },
  };
}
