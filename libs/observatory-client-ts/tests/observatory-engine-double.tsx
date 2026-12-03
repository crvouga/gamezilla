import { ClockProvider } from '@pkgs/clock-client-ts/solid';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import type { MutationClient } from '@pkgs/sync-engine-client-ts/create-mutation-client';
import { MutationClientContext } from '@pkgs/sync-engine-client-ts/mutation-client-context';
import { SyncEngineProvider } from '@pkgs/sync-engine-client-ts/sync-engine-context';
import type { SyncEngine } from '@pkgs/sync-engine-client-ts/sync-engine-port';
import type { MutateResult } from '@pkgs/sync-engine-shared-ts/mutations-types';
import type {
  ObservableQuery,
  QueryParams,
  QueryValue,
} from '@pkgs/sync-engine-shared-ts/queries-types';
import type {
  QueryState,
  QueryWatch,
  SyncState,
} from '@pkgs/sync-engine-snapshots-client-ts/query-state';
import type { JSX } from '@solidjs/web';
import { flush } from 'solid-js';

export type Scripted = {
  readonly asked: { readonly name: string; readonly params: unknown }[];
  readonly mutated: { readonly name: string; readonly args: unknown }[];
  readonly refreshed: () => number;
  readonly answer: (state: QueryState<unknown>) => void;
  readonly refuseWrites: () => void;
  readonly clock: ReturnType<typeof createHarnessClock>;
  readonly Provider: (props: { readonly children: JSX.Element }) => JSX.Element;
};

const FRESH = {
  validatedAtMs: 1,
  ageMs: 0,
  sourceAsOfMs: null,
  status: 'fresh',
} as const;

export function availableAnswer(
  value: unknown,
  sync: SyncState = { kind: 'synced' }
): QueryState<unknown> {
  return {
    availability: 'available',
    value,
    freshness: FRESH,
    sync,
    pendingWrites: 0,
  };
}

const NEVER_SCRIPTED = (name: string) => () =>
  Promise.reject(new Error(`${name} is not scripted`));

const inertDatabase: SyncEngine['db'] = {
  connect: async () => undefined,
  disconnect: async () => undefined,
  query: async () => [],
  run: async () => ({ changes: 0, lastInsertRowid: 0 }),
  transaction: (work) => work(inertDatabase),
  prepare: () => ({
    query: async () => [],
    run: async () => ({ changes: 0, lastInsertRowid: 0 }),
  }),
};

const NEVER_CHANGES = {
  getSnapshot: () => [],
  getHydrated: () => true,
  subscribe: () => () => undefined,
};

function inertEngine(): SyncEngine {
  return {
    db: inertDatabase,
    watch: () => NEVER_CHANGES,
    openQuery: () => ({
      getSnapshot: () => ({ availability: 'reading' }),
      subscribe: () => () => undefined,
    }),
    connect: async () => undefined,
    disconnect: async () => undefined,
    clearLocalData: async () => undefined,
    waitForFirstSync: async () => undefined,
    refreshQueries: async () => undefined,
    subscribeQuery: () => ({
      unsubscribe: () => undefined,
      waitForFirstSync: async () => undefined,
    }),
    subscribeQueries: () => ({
      ready: Promise.resolve(true),
      unsubscribe: () => undefined,
    }),
    status: {
      getSnapshot: () => ({
        connection: 'connected',
        online: true,
        hasSynced: true,
        hasEverSynced: true,
        lastSyncedAtMs: null,
        lastError: null,
        upgradeRequired: false,
      }),
      subscribe: () => () => undefined,
    },
    mutationOutcome: async () => 'confirmed',
    mutationFeedback: () => NEVER_CHANGES,
    openOperation: () => ({
      getSnapshot: () => null,
      subscribe: () => () => undefined,
    }),
    listRejections: async () => [],
    unheardRefusals: () => NEVER_CHANGES,
    pendingMutationCount: async () => 0,
    blobs: { put: NEVER_SCRIPTED('blobs.put') },
    cancelUnacceptedMutation: async () => 'not_cancellable',
    wakeUploads: () => undefined,
    notifyLocalMutation: () => undefined,
    ensurePush: () => undefined,
    registerMutationDrain: () => () => undefined,
  };
}

type Asked = { name: string; params: unknown };

function queryScript(initial: QueryState<unknown>) {
  const asked: Asked[] = [];
  const listeners = new Set<() => void>();
  let state = initial;
  let refreshes = 0;
  function openQuery<D extends ObservableQuery>(
    def: D,
    params: QueryParams<D>
  ): QueryWatch<QueryValue<D>>;
  function openQuery(
    def: { readonly name: string },
    params: unknown
  ): QueryWatch<unknown> {
    asked.push({ name: def.name, params });
    return {
      getSnapshot: () => state,
      subscribe: (listener) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
    };
  }
  return {
    asked,
    openQuery,
    refreshQueries: async () => {
      refreshes += 1;
    },
    refreshed: () => refreshes,
    answer: (next: QueryState<unknown>) => {
      state = next;
      for (const listener of listeners) listener();
      flush();
    },
  };
}

function mutationScript() {
  const mutated: { name: string; args: unknown }[] = [];
  let refuse = false;
  const mutationClient: MutationClient = {
    query: async () => [],
    drain: async () => undefined,
    mutate: async (mutation, args): Promise<MutateResult> => {
      mutated.push({ name: mutation.name, args });
      return refuse
        ? { ok: false, failures: [] }
        : { ok: true, mutationId: `m-${String(mutated.length)}` };
    },
  };
  return {
    mutated,
    mutationClient,
    refuseWrites: () => {
      refuse = true;
    },
  };
}

export function scriptedEngine(initial: QueryState<unknown>): Scripted {
  const clock = createHarnessClock({ startMs: 1_000 });
  const queries = queryScript(initial);
  const writes = mutationScript();
  const engine: SyncEngine = {
    ...inertEngine(),
    openQuery: queries.openQuery,
    refreshQueries: queries.refreshQueries,
  };
  return {
    asked: queries.asked,
    mutated: writes.mutated,
    refreshed: queries.refreshed,
    answer: queries.answer,
    refuseWrites: writes.refuseWrites,
    clock,
    Provider: (props) => (
      <ClockProvider clock={clock.clock} timers={clock.timers}>
        <SyncEngineProvider value={engine}>
          <MutationClientContext value={writes.mutationClient}>
            {props.children}
          </MutationClientContext>
        </SyncEngineProvider>
      </ClockProvider>
    ),
  };
}
