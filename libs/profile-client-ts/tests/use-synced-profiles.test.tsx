import { expect, test } from 'bun:test';
import { useSyncedProfiles } from '@libs/profile-client-ts/use-synced-profiles';
import { profilesByIds } from '@libs/profile-shared-ts/profiles-by-ids-query';
import { assertProperty } from '@pkgs/property-shared-ts/assert-property';
import { SyncEngineProvider } from '@pkgs/sync-engine-client-ts/sync-engine-context';
import { INITIAL_SYNC_STATUS } from '@pkgs/sync-engine-client-ts/sync-status';
import { render } from '@solidjs/testing-library';
import fc from 'fast-check';
import { createSignal, flush, Show } from 'solid-js';
import { fakeSyncEngine } from './fake-sync-engine';
import { mountProfileSubscriptions } from './profile-subscription-probe';

function profileIds(count: number): string[] {
  return Array.from(
    { length: count },
    (_, index) => `person-${String(index).padStart(4, '0')}`
  );
}

test('keeps the 201st requested profile subscribed', async () => {
  // regression: profile-subscriptions-truncate-large-lists
  const wanted = profileIds(201);
  const probe = mountProfileSubscriptions(() => wanted);
  try {
    expect(probe.activeIds()).toEqual(wanted);
    const schema = profilesByIds.params;
    if (schema === undefined) throw new Error('Missing profile query schema');
    for (const subscription of probe.subscriptions) {
      const result = await schema['~standard'].validate(subscription.params);
      expect(result.issues).toBeUndefined();
    }
  } finally {
    probe.unmount();
  }
  expect(probe.activeIds()).toEqual([]);
});

test('updates the complete set and releases every former subscription', () => {
  const initial = profileIds(401);
  const [wanted, setWanted] = createSignal<readonly string[]>(initial);
  const probe = mountProfileSubscriptions(wanted);
  try {
    expect(probe.activeIds()).toEqual(initial);
    const count = probe.subscriptions.length;
    setWanted([...initial.toReversed(), initial[0] ?? '', '']);
    flush();
    expect(probe.subscriptions).toHaveLength(count);
    setWanted(['person-0400', 'person-0401', 'person-0401', '']);
    flush();
    expect(probe.activeIds()).toEqual(['person-0400', 'person-0401']);
    expect(probe.subscriptions.slice(0, count).every((sub) => sub.closed)).toBe(
      true
    );
    setWanted([]);
    flush();
    expect(probe.activeIds()).toEqual([]);
  } finally {
    probe.unmount();
  }
});

test('retains every distinct requested profile within the existing query bound', async () => {
  await assertProperty(
    'profile subscriptions cover all requested identifiers',
    fc.asyncProperty(
      fc.array(fc.integer({ min: 0, max: 9999 }), {
        minLength: 180,
        maxLength: 450,
      }),
      async (values) => {
        const ids = values.map((value) => `person-${value}`);
        const wanted = [...new Set(ids)].sort();
        const probe = mountProfileSubscriptions(() => ids);
        try {
          expect(probe.activeIds()).toEqual(wanted);
          const schema = profilesByIds.params;
          if (schema === undefined)
            throw new Error('Missing profile query schema');
          for (const subscription of probe.subscriptions) {
            const result = await schema['~standard'].validate(
              subscription.params
            );
            expect(result.issues).toBeUndefined();
          }
        } finally {
          probe.unmount();
        }
        expect(probe.activeIds()).toEqual([]);
      }
    )
  );
});

test('coalesces concurrent callers on the same engine and releases cleanly on unmount', () => {
  const opened: { readonly ids: readonly string[]; closed: boolean }[] = [];
  const engine = fakeSyncEngine({
    watch: () => ({
      getSnapshot: () => [],
      getHydrated: () => true,
      subscribe: () => () => undefined,
    }),
    status: {
      getSnapshot: () => INITIAL_SYNC_STATUS,
      subscribe: () => () => undefined,
    },
    subscribeQuery: (_name, params) => {
      const ids = Array.isArray(params['ids']) ? params['ids'].map(String) : [];
      const entry = { ids, closed: false };
      opened.push(entry);
      return {
        unsubscribe: () => {
          entry.closed = true;
        },
        waitForFirstSync: () => Promise.resolve(),
      };
    },
  });
  function Caller(props: { readonly ids: readonly string[] }) {
    useSyncedProfiles(() => props.ids);
    return null;
  }
  const [showFirst, setShowFirst] = createSignal(true);
  const [showSecond, setShowSecond] = createSignal(true);
  const view = render(() => (
    <SyncEngineProvider value={engine}>
      <Show when={showFirst()}>
        <Caller ids={['alice', 'bob']} />
      </Show>
      <Show when={showSecond()}>
        <Caller ids={['bob', 'carol']} />
      </Show>
    </SyncEngineProvider>
  ));
  try {
    expect(opened.filter((s) => !s.closed).map((s) => s.ids)).toEqual([
      ['alice', 'bob', 'carol'],
    ]);
    setShowFirst(false);
    flush();
    expect(opened.filter((s) => !s.closed).map((s) => s.ids)).toEqual([
      ['bob', 'carol'],
    ]);
    setShowSecond(false);
    flush();
    expect(opened.filter((s) => !s.closed)).toEqual([]);
  } finally {
    view.unmount();
  }
});
