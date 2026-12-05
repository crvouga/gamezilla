import { expect, test } from 'bun:test';
import { bootBrowserObservability } from '@libs/app-root-client-ts/boot-browser-observability';
import { createInMemoryClientPorts } from '@libs/app-root-client-ts/in-memory-client-ports';
import { createOfflineNetworkController } from '@libs/app-root-client-ts/offline-network-controller';
import { wallClientEnv } from '@libs/app-root-client-ts/wall-client-env';
import { KvImplInMemory } from '@pkgs/kv-root-shared-ts/impl-in-memory';
import { silentOfflineLogger } from './offline-test-logger';

function readObsHelper(): string {
  const helper: unknown = Reflect.get(window, '__obs');
  if (typeof helper !== 'function')
    throw new Error('the observability helper was not installed');
  return String(helper());
}

// regression: observability-sdk-in-startup-chunk
test('booting observability names the session at once and leaves the telemetry SDK to the caller to start', () => {
  const ids: string[] = [];
  const starts: (() => void)[] = [];
  const offline = createOfflineNetworkController(
    new KvImplInMemory(),
    silentOfflineLogger
  );
  const env = {
    ...wallClientEnv({
      http: {
        fetch: () => Promise.reject(new Error('This check uses no HTTP')),
      },
      serverUrl: 'https://api.example.test',
      offline,
      objectStore: createInMemoryClientPorts().objectStore,
      room: () => {
        throw new Error('This check opens no room');
      },
    }),
    createId: () => {
      ids.push(`id-${String(ids.length)}`);
      return ids.at(-1) ?? '';
    },
  };
  bootBrowserObservability({
    env,
    offline,
    timeOriginMs: 0,
    monotonicNow: () => 0,
    startWhen: (start) => starts.push(start),
  });
  expect(ids).toEqual(['id-0']);
  expect(starts).toHaveLength(1);
  expect(readObsHelper()).toContain('session.id=id-0');
});
