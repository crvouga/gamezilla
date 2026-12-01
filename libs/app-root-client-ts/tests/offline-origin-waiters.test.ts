import { expect, test } from 'bun:test';
import { createOfflineNetworkController } from '@libs/app-root-client-ts/offline-network-controller';
import { createOfflineOriginAvailability } from '@libs/app-root-client-ts/offline-network-state';
import { HttpAbortError } from '@pkgs/http-client-shared-ts/http-abort-error';
import type {
  OriginAvailability,
  OriginAvailabilityPhase,
} from '@pkgs/http-client-shared-ts/origin-availability';
import { KvImplInMemory } from '@pkgs/kv-root-shared-ts/impl-in-memory';

type Waiter = {
  readonly resolve: () => void;
  readonly reject: (error: Error) => void;
};

function physicalOrigin(): OriginAvailability & {
  readonly reach: () => void;
} {
  const waiters = new Set<Waiter>();
  let phase: OriginAvailabilityPhase = 'unavailable';
  return {
    kind: 'health',
    getSnapshot: () => ({ phase, lastLatencyMs: null, healthUrl: '' }),
    subscribe: () => () => undefined,
    start: () => undefined,
    stop: () => {
      for (const waiter of [...waiters])
        waiter.reject(new HttpAbortError('Origin availability stopped'));
      waiters.clear();
    },
    waitUntilAvailable: () =>
      phase === 'available'
        ? Promise.resolve()
        : new Promise<void>((resolve, reject) => {
            waiters.add({ resolve, reject });
          }),
    noteNetworkFailure: () => undefined,
    noteSuccess: () => undefined,
    isHealthProbeUrl: () => false,
    matchesOrigin: () => false,
    refresh: () => Promise.resolve(),
    reach() {
      phase = 'available';
      for (const waiter of [...waiters]) waiter.resolve();
      waiters.clear();
    },
  };
}

async function settle(): Promise<void> {
  for (let turn = 0; turn < 5; turn += 1) await Promise.resolve();
}

// regression: offline-origin-wait-gives-up
test('a wait for the origin outlives the person working offline and resolves once it is reachable online', async () => {
  const controller = createOfflineNetworkController(new KvImplInMemory());
  await controller.ready();
  const physical = physicalOrigin();
  const origin = createOfflineOriginAvailability(controller, physical);
  origin.start();
  let settled: 'waiting' | 'resolved' | Error = 'waiting';
  void origin.waitUntilAvailable().then(
    () => {
      settled = 'resolved';
    },
    (error: Error) => {
      settled = error;
    }
  );

  controller.setOffline(true);
  await settle();
  expect(settled).toBe('waiting');

  controller.setOffline(false);
  await settle();
  expect(settled).toBe('waiting');

  physical.reach();
  await settle();
  expect(settled).toBe('resolved');
});

test('a wait for the origin still ends when its own signal aborts', async () => {
  const controller = createOfflineNetworkController(new KvImplInMemory());
  await controller.ready();
  const origin = createOfflineOriginAvailability(
    controller,
    physicalOrigin()
  );
  const abort = new AbortController();
  const waiting = origin.waitUntilAvailable(abort.signal);
  abort.abort();
  await expect(waiting).rejects.toBeInstanceOf(HttpAbortError);
});

test('a wait for the origin ends when the origin availability is stopped for good', async () => {
  const controller = createOfflineNetworkController(new KvImplInMemory());
  await controller.ready();
  const origin = createOfflineOriginAvailability(
    controller,
    physicalOrigin()
  );
  const waiting = origin.waitUntilAvailable();
  origin.stop();
  await expect(waiting).rejects.toBeInstanceOf(HttpAbortError);
});
