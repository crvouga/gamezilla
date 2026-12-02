import { describe, expect, test } from 'bun:test';
import { createQuery } from '@pkgs/sync-engine-client-ts/create-query';
import { SyncEngineProvider } from '@pkgs/sync-engine-client-ts/sync-engine-context';
import { defineQuery } from '@pkgs/sync-engine-shared-ts/define-query';
import type {
  ObservableQuery,
  QueryParams,
  QueryValue,
} from '@pkgs/sync-engine-shared-ts/queries-types';
import type {
  QueryState,
  QueryWatch,
} from '@pkgs/sync-engine-snapshots-client-ts/query-state';
import { render, screen } from '@solidjs/testing-library';
import { createSignal, flush, Match, Switch } from 'solid-js';
import { fakeSyncEngine } from './fake-sync-engine';

function userIdOf(params: unknown): string {
  if (
    typeof params === 'object' &&
    params !== null &&
    'userId' in params &&
    typeof params.userId === 'string'
  )
    return params.userId;
  throw new TypeError('openQuery params must carry a userId');
}

const params = {
  '~standard': {
    version: 1 as const,
    vendor: 'test',
    validate: (value: unknown) =>
      typeof value === 'object' &&
      value !== null &&
      'userId' in value &&
      typeof value.userId === 'string'
        ? { value: value }
        : { issues: [{ message: 'userId required' }] },
  },
};

const result = {
  '~standard': {
    version: 1 as const,
    vendor: 'test',
    validate: (value: unknown) =>
      typeof value === 'number'
        ? { value }
        : { issues: [{ message: 'number required' }] },
  },
};

const stat = defineQuery({ name: 'stat', params, result });

type FakeWatch = {
  state: QueryState<number>;
  listeners: Set<() => void>;
};

// The fake serves only `stat`, whose value is a number. This guard checks that
// at runtime and narrows the generic port's value type to match.
function isStatState<D extends ObservableQuery>(
  def: D,
  _state: QueryState<unknown>
): _state is QueryState<QueryValue<D>> {
  return def === stat;
}

function statState<D extends ObservableQuery>(
  def: D,
  state: QueryState<number>
): QueryState<QueryValue<D>> {
  if (isStatState(def, state)) return state;
  throw new TypeError('the fake engine serves only the stat query');
}

function fakeEngine() {
  const opened: string[] = [];
  const watches = new Map<string, FakeWatch>();
  const engine = fakeSyncEngine({
    openQuery: <D extends ObservableQuery>(
      def: D,
      requested: QueryParams<D>
    ): QueryWatch<QueryValue<D>> => {
      const userId = userIdOf(requested);
      opened.push(userId);
      let watch = watches.get(userId);
      if (watch === undefined) {
        watch = {
          state: { availability: 'reading' },
          listeners: new Set<() => void>(),
        };
        watches.set(userId, watch);
      }
      const shared = watch;
      return {
        getSnapshot: () => statState(def, shared.state),
        subscribe: (listener: () => void) => {
          shared.listeners.add(listener);
          return () => shared.listeners.delete(listener);
        },
      };
    },
  });
  const publish = (userId: string, state: QueryState<number>) => {
    const watch = watches.get(userId);
    if (watch === undefined) throw new Error('not opened');
    watch.state = state;
    for (const listener of watch.listeners) listener();
    flush();
  };
  return { engine, opened, watches, publish };
}

const available = (
  value: number
): Extract<QueryState<number>, { availability: 'available' }> => ({
  availability: 'available',
  value,
  freshness: {
    validatedAtMs: 0,
    ageMs: 0,
    sourceAsOfMs: null,
    status: 'fresh',
  },
  sync: { kind: 'synced' },
  pendingWrites: 0,
});

function Probe(props: { readonly userId: () => string }) {
  const state = createQuery(stat, () => ({ userId: props.userId() }));
  return (
    <p data-testid="out">
      <Switch>
        <Match when={state().availability === 'reading'}>reading</Match>
        <Match when={state().availability === 'not_downloaded'}>
          not-downloaded
        </Match>
        <Match when={state().availability === 'denied'}>denied</Match>
        <Match when={state().availability === 'available'}>
          value:
          {(() => {
            const current = state();
            return current.availability === 'available' ? current.value : '';
          })()}
        </Match>
      </Switch>
    </p>
  );
}

describe('createQuery(definition, params)', () => {
  test('renders reading, then available zero, and keeps showing it through a refresh', () => {
    const fake = fakeEngine();
    render(() => (
      <SyncEngineProvider value={fake.engine}>
        <Probe userId={() => 'u1'} />
      </SyncEngineProvider>
    ));
    expect(screen.getByTestId('out')).toHaveTextContent('reading');
    fake.publish('u1', available(0));
    expect(screen.getByTestId('out')).toHaveTextContent('value:0');
    const refreshing: QueryState<number> = {
      ...available(0),
      sync: { kind: 'refreshing' },
    };
    fake.publish('u1', refreshing);
    expect(screen.getByTestId('out')).toHaveTextContent('value:0');
  });

  test('a changed parameter opens the new scope and releases the old one', () => {
    const fake = fakeEngine();
    const [userId, setUserId] = createSignal('u1');
    render(() => (
      <SyncEngineProvider value={fake.engine}>
        <Probe userId={userId} />
      </SyncEngineProvider>
    ));
    fake.publish('u1', available(5));
    setUserId('u2');
    flush();
    expect(fake.opened).toEqual(['u1', 'u2']);
    expect(fake.watches.get('u1')?.listeners.size).toBe(0);
    expect(fake.watches.get('u2')?.listeners.size).toBe(1);
    expect(screen.getByTestId('out')).toHaveTextContent('reading');
    fake.publish('u2', {
      availability: 'not_downloaded',
      sync: { kind: 'synced' },
    });
    expect(screen.getByTestId('out')).toHaveTextContent('not-downloaded');
    fake.publish('u2', { availability: 'denied' });
    expect(screen.getByTestId('out')).toHaveTextContent('denied');
  });

  test('re-reading with an equal parameter value does not reopen the scope', () => {
    const fake = fakeEngine();
    const [tick, setTick] = createSignal(0);
    render(() => (
      <SyncEngineProvider value={fake.engine}>
        <Probe userId={() => (tick() >= 0 ? 'u1' : 'never')} />
      </SyncEngineProvider>
    ));
    setTick(1);
    flush();
    expect(fake.opened).toEqual(['u1']);
  });
});
