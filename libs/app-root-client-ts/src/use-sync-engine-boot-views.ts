import { traceBrowserStartup } from '@libs/app-env-client-ts/browser-boundaries';
import {
  useClientEnv,
  useSyncEnginePool,
} from '@libs/app-env-client-ts/client-env-context';
import type { SyncApiFetch } from '@libs/app-env-client-ts/sync-api';
import { exposeLocalSqlForTests } from '@libs/app-root-shared-ts/test-local-sql';
import { useGetFreshAuthToken } from '@libs/auth-client-ts/use-fresh-auth-token';
import { useTimers } from '@pkgs/clock-client-ts/solid';
import { useLogger } from '@pkgs/logger-client-ts/solid';
import type { SyncClientAuth } from '@pkgs/sync-engine-client-ts/sync-http-client';
import {
  type Accessor,
  createEffect,
  createMemo,
  createSignal,
  untrack,
} from 'solid-js';
import { useAppData } from './app-subs-context';
import { BOOT_STUCK_MESSAGE } from './boot-error-message';
import type {
  ReadySyncEngine,
  SyncEngineBootAttempt,
} from './create-sync-engine-boot-state';
import { createSyncEngineBootState } from './create-sync-engine-boot-state';
import { useAppHost } from './embedded-app-context';
import { useLocalIdentity } from './identity-context';
import { originAvailabilityFor } from './origin-availability-for-env';

const BOOT_STUCK_MS = 30_000;

function buildSyncPoolOptions(args: {
  readonly env: ReturnType<typeof useClientEnv>;
  readonly loadApp: ReturnType<typeof useAppData>;
  readonly auth: SyncClientAuth;
  readonly getFreshAuthToken: ReturnType<typeof useGetFreshAuthToken>;
  readonly availability: ReturnType<typeof originAvailabilityFor>;
  readonly databaseName: string;
  readonly userId: string;
}) {
  const { env, availability } = args;
  return {
    loadApp: args.loadApp,
    openSqlClient: (openArgs: Parameters<typeof env.openSqlClient>[0]) =>
      env.openSqlClient(openArgs),
    syncLease: env.syncLease,
    ...(env.reconcileIntervalMs !== undefined
      ? { reconcileIntervalMs: env.reconcileIntervalMs }
      : {}),
    createPubSub: env.createPubSub,
    ...(env.canSubscribe !== undefined
      ? { canSubscribe: env.canSubscribe }
      : {}),
    config: { getApiUrl: () => env.serverUrl },
    fetchFn: env.server satisfies SyncApiFetch,
    auth: args.auth,
    clock: env.clock,
    timers: env.timers,
    createId: env.createId,
    random: env.random,
    network: env.network,
    lifecycle: env.lifecycle,
    moderation: env.moderation,
    getFreshAuthToken: args.getFreshAuthToken,
    databaseName: args.databaseName,
    userId: args.userId,
    ...(availability.kind === 'health'
      ? {
          waitUntilAvailable: (signal?: AbortSignal | null) =>
            availability.waitUntilAvailable(signal),
        }
      : {}),
  };
}

function useSyncBootAttempt(args: {
  readonly userId: Accessor<string>;
}): Accessor<SyncEngineBootAttempt> {
  const env = useClientEnv();
  const loadApp = useAppData();
  const pool = useSyncEnginePool();
  const identity = useLocalIdentity();
  const getFreshAuthToken = useGetFreshAuthToken();
  const availability = originAvailabilityFor(env);
  const auth: SyncClientAuth = {
    getAccountId: () => untrack(identity.userId),
    getDeviceId: () => untrack(identity.deviceId),
    getSessionToken: () => untrack(identity.sessionToken),
  };
  const databaseName = createMemo(() =>
    env.resolveDatabaseName({ userId: args.userId() })
  );

  return createMemo<SyncEngineBootAttempt>(() => {
    const engine = pool.getOrCreate(
      buildSyncPoolOptions({
        env,
        loadApp,
        auth,
        getFreshAuthToken,
        availability,
        databaseName: databaseName(),
        userId: args.userId(),
      })
    );
    const ready: Promise<ReadySyncEngine> = Promise.all([
      engine,
      loadApp(),
    ]).then(([engine, app]) => ({
      engine,
      loadRegistry: () => pool.mutationRegistry(),
      turnGames: app.turnGames,
    }));
    return { ready };
  });
}

export type SyncEngineBootViews = {
  readonly bootError: Accessor<Error | null>;
  readonly ready: Accessor<ReadySyncEngine | null>;
  readonly stuckError: Accessor<Error | null>;
};

export function useSyncEngineBootViews(args: {
  readonly userId: Accessor<string>;
}): SyncEngineBootViews {
  const timers = useTimers();
  const host = useAppHost();
  const log = useLogger('sync-engine-boot');
  const attempt = useSyncBootAttempt({ userId: args.userId });

  const boot = createSyncEngineBootState({
    boot: attempt,
    warm: () => null,
    onError: (error) =>
      log.error('local database boot failed', { error: error.message }),
  });
  createEffect(boot, (state) => {
    if (state.phase !== 'ready') return;
    const { engine } = state.ready;
    void traceBrowserStartup('client.sync.connect', () =>
      engine.connect()
    ).catch((error: unknown) =>
      log.error('sync engine connect failed', {
        error: error instanceof Error ? error.message : String(error),
      })
    );
    return host.documentHistory ? exposeLocalSqlForTests(engine.db) : undefined;
  });

  const [stuck, setStuck] = createSignal(false);
  createEffect(
    () => boot().phase,
    (phase) => {
      setStuck(false);
      if (phase !== 'loading') return;
      const id = timers.setTimeout(() => setStuck(true), BOOT_STUCK_MS);
      return () => timers.clearTimeout(id);
    }
  );

  return {
    bootError: () => {
      const state = boot();
      return state.phase === 'error' ? state.error : null;
    },
    ready: () => {
      const state = boot();
      return state.phase === 'ready' ? state.ready : null;
    },
    stuckError: () =>
      stuck() && boot().phase === 'loading'
        ? new Error(BOOT_STUCK_MESSAGE)
        : null,
  };
}
