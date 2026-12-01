import type { Sql } from '@pkgs/sql-root-shared-ts/sql';
import { SyncEngineProvider } from '@pkgs/sync-engine-client-ts/sync-engine-context';
import type { SyncEngine } from '@pkgs/sync-engine-client-ts/sync-engine-port';
import { INITIAL_SYNC_STATUS } from '@pkgs/sync-engine-client-ts/sync-status';
import type { JSX } from '@solidjs/web';
import { flush } from 'solid-js';

type Row = Record<string, unknown>;

export function slowLocalEngine(answers: (query: Sql<Row>) => readonly Row[]) {
  let hydrated = false;
  const listeners = new Set<() => void>();
  const subscribed: string[] = [];
  const engine = {
    watch: (query: Sql<Row>) => ({
      getSnapshot: () => (hydrated ? answers(query) : []),
      getHydrated: () => hydrated,
      subscribe: (listener: () => void) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
    }),
    subscribeQueries: (queries: readonly { readonly name: string }[]) => {
      subscribed.push(...queries.map((query) => query.name));
      return { unsubscribe: () => undefined, ready: Promise.resolve(true) };
    },
    status: {
      getSnapshot: () => INITIAL_SYNC_STATUS,
      subscribe: () => () => undefined,
    },
  } as unknown as SyncEngine;
  return {
    Provider: (props: { readonly children: JSX.Element }): JSX.Element => (
      <SyncEngineProvider value={engine}>{props.children}</SyncEngineProvider>
    ),
    subscribed: (): readonly string[] => subscribed,
    answer: (): void => {
      hydrated = true;
      for (const listener of listeners) listener();
      flush();
    },
  };
}
