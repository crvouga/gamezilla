import { createServer } from '@libs/app-root-server-ts/create-server';
import type { ServerEnv } from '@libs/app-root-shared-ts/server-env';
import { shippedModerationRules } from '@libs/moderation-shared-ts/moderation-rules';
import { APP_AUTH_PROVIDER } from '@libs/runtime-server-ts/app-auth-provider';
import { appSubServers } from '@libs/runtime-server-ts/app-sub-servers';
import { APP } from '@libs/runtime-shared-ts/app-subs';
import { composeSubServers } from '@libs/sub-shared-ts/compose-server';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { ObjectStoreImplInMemory } from '@pkgs/object-store-root-shared-ts/impl-in-memory';
import { createRecordSecretStore } from '@pkgs/secret-store-shared-ts/record-secret-store';

export const noRooms: Parameters<typeof appSubServers>[0]['rooms'] = {
  read: () => Promise.reject(new Error('no rooms in this test')),
  setAvailability: () => Promise.reject(new Error('no rooms in this test')),
  send: () => Promise.reject(new Error('no rooms in this test')),
  disconnect: () => Promise.reject(new Error('no rooms in this test')),
  eraseIdentity: () => Promise.reject(new Error('no rooms in this test')),
};

export async function mountedApi() {
  const { clock, timers } = createHarnessClock({ startMs: 0 });
  let ids = 0;
  const env: ServerEnv = {
    clock,
    timers,
    createId: () => `id-${++ids}`,
    random: () => 0.5,
    seed: 1n,
    openSqlClient: () => Promise.reject(new Error('no database in this test')),
    events: null,
    kv: null,
    blob: new ObjectStoreImplInMemory(),
    billing: null,
    tts: null,
    llm: null,
    secrets: createRecordSecretStore({
      DATABASE_URL: 'postgresql://example.test/none',
      API_URL: 'https://api.example.test',
      AUTH_SECRET: 'a'.repeat(48),
    }),
    auth: APP_AUTH_PROVIDER,
    moderation: shippedModerationRules(),
    protection: 'standard',
    serverUrl: 'https://api.example.test',
    skipDatabaseUrlPolicy: true,
    fetch: () => Promise.reject(new Error('no network in this test')),
  };
  return await createServer(env, {
    app: APP,
    servers: composeSubServers(
      appSubServers({ billing: null, rooms: noRooms })
    ),
  });
}
