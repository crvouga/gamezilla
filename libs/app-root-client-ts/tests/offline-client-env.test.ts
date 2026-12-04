import { expect, test } from 'bun:test';
import type { ClientEnv } from '@libs/app-env-client-ts/client-env';
import type { ClientPubSubArgs } from '@libs/app-env-client-ts/create-client-pubsub';
import { createOfflineClientEnv } from '@libs/app-root-client-ts/offline-client-env';
import { createOfflineNetworkController } from '@libs/app-root-client-ts/offline-network-controller';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { KvImplInMemory } from '@pkgs/kv-root-shared-ts/impl-in-memory';
import { createNoopLogger } from '@pkgs/logger-shared-ts/logger';
import { createInMemoryPubSub } from '@pkgs/pubsub-root-shared-ts/in-memory';
import { authClientPortDouble } from './auth-client-port-double';
import { clientEnvDouble, clientPubSubArgs } from './client-env-double';
import { silentOfflineLogger } from './offline-test-logger';

function networkEnv(overrides: Partial<ClientEnv> = {}): ClientEnv {
  return clientEnvDouble({
    events: createInMemoryPubSub({ logger: createNoopLogger() }),
    createPubSub: () => createInMemoryPubSub({ logger: createNoopLogger() }),
    ...overrides,
  });
}

// regression: offline-production-push-factory
test('the offline composition preserves the injected live-update factory and connection arguments', async () => {
  const offline = createOfflineNetworkController(
    new KvImplInMemory(),
    silentOfflineLogger
  );
  await offline.ready();
  offline.setOffline(true);
  const urls: string[] = [];
  const source = networkEnv({
    createPubSub: (args) => {
      urls.push(args.url);
      return createInMemoryPubSub({ logger: createNoopLogger() });
    },
  });
  const client = createOfflineClientEnv(source, offline);
  const push = client.env.createPubSub(
    clientPubSubArgs('wss://app.example.test/api/pubsub')
  );
  const detach = push?.subscribe('account:alice', () => undefined);
  expect(urls).toEqual([]);

  offline.setOffline(false);
  expect(urls).toEqual(['wss://app.example.test/api/pubsub']);
  offline.setOffline(true);
  expect(push?.status()).toBe('down');
  offline.setOffline(false);
  expect(urls).toEqual([
    'wss://app.example.test/api/pubsub',
    'wss://app.example.test/api/pubsub',
  ]);
  detach?.();
  push?.close();
});

// regression: offline-auth-inflight-http
test('auth receives gated HTTP so going offline aborts requests already underway', async () => {
  const offline = createOfflineNetworkController(
    new KvImplInMemory(),
    silentOfflineLogger
  );
  await offline.ready();
  let signal: AbortSignal | undefined;
  let requests = 0;
  const source = networkEnv({
    server: async (_input, init) => {
      requests += 1;
      signal = init?.signal ?? undefined;
      return await new Promise<Response>(() => undefined);
    },
    createAuthClient: (http) =>
      authClientPortDouble({
        session: {
          getSnapshot: () => ({ session: null, isHydrated: true, error: null }),
          subscribe: () => () => undefined,
          refresh: async () => {
            await http('https://example.test/auth/session');
          },
        },
      }),
  });
  const client = createOfflineClientEnv(source, offline);
  const auth = client.env.createAuthClient(client.env.server);
  const firstRefresh = auth.session.refresh().catch((error: unknown) => error);
  await Promise.resolve();

  offline.setOffline(true);

  expect(signal?.aborted).toBe(true);
  expect(await firstRefresh).toBeInstanceOf(Error);
  await expect(auth.session.refresh()).rejects.toMatchObject({
    name: 'HttpNetworkError',
  });
  expect(requests).toBe(1);
});

// regression: population-observation-factory-arguments
test('observation subscriptions preserve injected credentials and the offline live-update factory', async () => {
  const offline = createOfflineNetworkController(
    new KvImplInMemory(),
    silentOfflineLogger
  );
  await offline.ready();
  offline.setOffline(true);
  const calls: ClientPubSubArgs[] = [];
  const source = networkEnv({
    createPubSub: (args) => {
      calls.push(args);
      return createInMemoryPubSub({ logger: createNoopLogger() });
    },
  });
  const args: ClientPubSubArgs = {
    url: 'wss://app.example.test/api/pubsub',
    credentials: async () => ({ token: 'test-credential', anonId: 'device' }),
    timers: source.timers,
    random: source.random,
    logger: createNoopLogger(),
  };
  const push = createOfflineClientEnv(source, offline).env.createPubSub(args);
  const detach = push?.subscribe(
    'synthetic-population:administration',
    () => undefined
  );
  expect(calls).toEqual([]);
  offline.setOffline(false);
  expect(calls).toEqual([args]);
  offline.setOffline(true);
  expect(push?.status()).toBe('down');
  detach?.();
  push?.close();
});

// regression: offline-wrapper-hides-missing-broker
test('a missing live-update address stays unavailable until its address hydrates', async () => {
  const offline = createOfflineNetworkController(
    new KvImplInMemory(),
    silentOfflineLogger
  );
  await offline.ready();
  const urls: string[] = [];
  let closed = 0;
  const source = networkEnv({
    createPubSub: (args) => {
      urls.push(args.url);
      if (args.url.length === 0) return null;
      const port = createInMemoryPubSub({ logger: createNoopLogger() });
      const close = port.close.bind(port);
      port.close = () => {
        closed += 1;
        close();
      };
      return port;
    },
  });
  const env = createOfflineClientEnv(source, offline).env;
  expect(env.createPubSub(clientPubSubArgs(''))).toBeNull();
  const push = env.createPubSub(clientPubSubArgs('ws://app.test/api/pubsub'));
  expect(push).not.toBeNull();
  present(push, 'push').subscribe('user:alice', () => undefined);
  expect(urls).toEqual(['', 'ws://app.test/api/pubsub']);
  offline.setOffline(true);
  expect(closed).toBe(1);
  offline.setOffline(false);
  expect(urls).toEqual([
    '',
    'ws://app.test/api/pubsub',
    'ws://app.test/api/pubsub',
  ]);
  present(push, 'push').close();
  expect(closed).toBe(2);
});
