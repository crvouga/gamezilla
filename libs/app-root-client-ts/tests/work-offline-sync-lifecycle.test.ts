import { expect, test } from 'bun:test';
import type { ClientEnv } from '@libs/app-env-client-ts/client-env';
import { createInMemoryClientPorts } from '@libs/app-root-client-ts/in-memory-client-ports';
import { createOfflineClientEnv } from '@libs/app-root-client-ts/offline-client-env';
import { createOfflineNetworkController } from '@libs/app-root-client-ts/offline-network-controller';
import { createAppSyncLifecycle } from '@libs/app-root-shared-ts/app-sync-lifecycle';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { KvImplInMemory } from '@pkgs/kv-root-shared-ts/impl-in-memory';
import type { AppLifecycleEvent } from '@pkgs/sync-engine-shared-ts/app-lifecycle';

function networkEnv(): ClientEnv {
  // Only the network state port is exercised; the other ports are unused.
  return {
    ...createInMemoryClientPorts(),
    ...createHarnessClock(),
    kv: new KvImplInMemory(),
  } as unknown as ClientEnv;
}

// regression: work-offline-online-only-action-refused-locally
test('choosing Work offline takes the sync engine offline at once, and Work online brings it back', async () => {
  const offline = createOfflineNetworkController(new KvImplInMemory());
  await offline.ready();
  const { env } = createOfflineClientEnv(networkEnv(), offline);
  const lifecycle = createAppSyncLifecycle(env.network);
  const events: AppLifecycleEvent[] = [];
  lifecycle.subscribe((event) => events.push(event));
  expect(lifecycle.isOnline()).toBe(true);

  offline.setOffline(true);
  expect(lifecycle.isOnline()).toBe(false);
  expect(events).toEqual(['offline']);

  offline.setOffline(false);
  expect(lifecycle.isOnline()).toBe(true);
  expect(events).toEqual(['offline', 'online']);
});
