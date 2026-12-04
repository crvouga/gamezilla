import { afterEach, expect, test } from 'bun:test';
import { useFeedbackDelivery } from '@libs/billing-client-ts/use-feedback-delivery';
import { SyncEngineProvider } from '@pkgs/sync-engine-client-ts/sync-engine-context';
import type { WatchSubscription } from '@pkgs/sync-engine-client-ts/sync-engine-port';
import { cleanup, render, screen, waitFor } from '@solidjs/testing-library';
import { flush } from 'solid-js';
import { fakeSyncEngine } from './fake-sync-engine';

afterEach(cleanup);

function slowFeedbackRead() {
  let hydrated = false;
  let asked = false;
  const listeners = new Set<() => void>();
  function subscription<T>(): WatchSubscription<readonly T[]> {
    return {
      getSnapshot: () => [],
      getHydrated: () => hydrated,
      subscribe: (listener: () => void) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
    };
  }
  const engine = fakeSyncEngine({
    mutationFeedback: () => {
      asked = true;
      return subscription();
    },
    watch: <T extends Record<string, unknown>>() => subscription<T>(),
  });
  function Probe() {
    const delivery = useFeedbackDelivery(() => 'subscription-1');
    return <p data-testid="loading">{String(delivery.isLoading())}</p>;
  }
  render(() => (
    <SyncEngineProvider value={engine}>
      <Probe />
    </SyncEngineProvider>
  ));
  return {
    asked: () => asked,
    answer: () => {
      hydrated = true;
      for (const listener of listeners) listener();
      flush();
    },
  };
}

test('feedback delivery reports loading until the local mutation record answers', async () => {
  const device = slowFeedbackRead();
  await waitFor(() => expect(device.asked()).toBe(true));
  expect(screen.getByTestId('loading').textContent).toBe('true');
  device.answer();
  await waitFor(() =>
    expect(screen.getByTestId('loading').textContent).toBe('false')
  );
});
