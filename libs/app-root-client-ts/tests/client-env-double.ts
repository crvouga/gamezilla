import type { ClientEnv } from '@libs/app-env-client-ts/client-env';
import type { ClientPubSubArgs } from '@libs/app-env-client-ts/create-client-pubsub';
import { createInMemoryClientPorts } from '@libs/app-root-client-ts/in-memory-client-ports';
import { shippedModerationRules } from '@libs/moderation-shared-ts/moderation-rules';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { KvImplInMemory } from '@pkgs/kv-root-shared-ts/impl-in-memory';
import { createNoopLogger } from '@pkgs/logger-shared-ts/logger';
import { createInMemoryPubSub } from '@pkgs/pubsub-root-shared-ts/in-memory';
import { createInMemorySecureStorage } from '@pkgs/secure-storage-root-shared-ts/impl-memory';
import { createSecureStorageStore } from '@pkgs/secure-storage-root-shared-ts/secure-storage-store';
import { authClientPortDouble } from './auth-client-port-double';

/** A complete client environment backed by in-memory ports; a test overrides what it exercises. */
export function clientEnvDouble(overrides: Partial<ClientEnv> = {}): ClientEnv {
  const harness = createHarnessClock();
  let ids = 0;
  return {
    ...createInMemoryClientPorts(),
    clock: harness.clock,
    timers: harness.timers,
    createId: () => `id-${++ids}`,
    random: () => 0.5,
    seed: 1n,
    server: async () => new Response('ok'),
    events: createInMemoryPubSub({ logger: createNoopLogger() }),
    createPubSub: () => null,
    openSqlClient: () => Promise.reject(new Error('no local database here')),
    kv: new KvImplInMemory(),
    secureStorage: createSecureStorageStore(createInMemorySecureStorage()),
    room: () => {
      throw new Error('no live room in this test');
    },
    serverUrl: 'http://localhost',
    createAuthClient: () => authClientPortDouble(),
    openExternalUrl: () => Promise.resolve(),
    resolveDatabaseName: ({ userId }) => `user_${userId}`,
    mutationSuccessHoldMs: 0,
    moderation: shippedModerationRules(),
    ...overrides,
  };
}

export function clientPubSubArgs(url: string): ClientPubSubArgs {
  const harness = createHarnessClock();
  return {
    url,
    credentials: async () => ({ token: 'test-credential', anonId: 'device' }),
    timers: harness.timers,
    random: () => 0.5,
    logger: createNoopLogger(),
  };
}
