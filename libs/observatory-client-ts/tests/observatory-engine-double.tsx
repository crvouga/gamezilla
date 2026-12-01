import { ClockProvider } from '@pkgs/clock-client-ts/solid';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { MutationClientContext } from '@pkgs/sync-engine-client-ts/mutation-client-context';
import { SyncEngineProvider } from '@pkgs/sync-engine-client-ts/sync-engine-context';
import type { SyncEngine } from '@pkgs/sync-engine-client-ts/sync-engine-port';
import type { MutateResult } from '@pkgs/sync-engine-shared-ts/mutations-types';
import type { QueryState } from '@pkgs/sync-engine-snapshots-client-ts/query-state';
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

export function scriptedEngine(initial: QueryState<unknown>): Scripted {
  const clock = createHarnessClock({ startMs: 1_000 });
  const asked: { name: string; params: unknown }[] = [];
  const mutated: { name: string; args: unknown }[] = [];
  const listeners = new Set<() => void>();
  let state = initial;
  let refreshes = 0;
  let refuse = false;
  const engine = {
    watch: () => ({
      getSnapshot: () => [],
      getHydrated: () => true,
      subscribe: () => () => undefined,
    }),
    openQuery: (def: { readonly name: string }, params: unknown) => {
      asked.push({ name: def.name, params });
      return {
        getSnapshot: () => state,
        subscribe: (listener: () => void) => {
          listeners.add(listener);
          return () => listeners.delete(listener);
        },
      };
    },
    openOperation: () => ({
      getSnapshot: () => null,
      subscribe: () => () => undefined,
    }),
    refreshQueries: async () => {
      refreshes += 1;
    },
    status: {
      getSnapshot: () => ({ online: true }),
      subscribe: () => () => undefined,
    },
  } as unknown as SyncEngine;
  const mutationClient = {
    query: () => Promise.resolve([]),
    drain: () => Promise.resolve(),
    mutate: async (mutation: { readonly name: string }, args: unknown) => {
      mutated.push({ name: mutation.name, args });
      return refuse
        ? ({ ok: false, failures: [] } as unknown as MutateResult)
        : ({
            ok: true,
            mutationId: `m-${String(mutated.length)}`,
          } as MutateResult);
    },
  };
  return {
    asked,
    mutated,
    refreshed: () => refreshes,
    answer: (next) => {
      state = next;
      for (const listener of listeners) listener();
      flush();
    },
    refuseWrites: () => {
      refuse = true;
    },
    clock,
    Provider: (props) => (
      <ClockProvider clock={clock.clock} timers={clock.timers}>
        <SyncEngineProvider value={engine}>
          <MutationClientContext value={mutationClient as never}>
            {props.children}
          </MutationClientContext>
        </SyncEngineProvider>
      </ClockProvider>
    ),
  };
}
