import type { DesiredClientConfig } from '@libs/app-config-server-ts/ensure-client-config-materialized';
import { EnsureClientConfigMaterialized } from '@libs/app-config-server-ts/ensure-client-config-materialized';
import type { DeploymentProtection } from '@libs/app-root-shared-ts/env';
import { apiRequestAsyncLocalStorage } from '@libs/app-root-shared-ts/request-scope';
import { ApiSecretName } from '@libs/app-root-shared-ts/secret-names';
import { wrapSqlClientForObservability } from '@libs/app-root-shared-ts/wrap-sql-client';
import type { ApiHonoEnv } from '@libs/auth-shared-ts/api-hono-env';
import { appAuth } from '@libs/auth-shared-ts/auth-context';
import { SessionAuth } from '@libs/auth-shared-ts/session-middleware';
import type { AuthContext } from '@libs/auth-shared-ts/types';
import { assertNonProdDatabaseUrl } from '@libs/db-shared-ts/database-url-policy';
import type { OpenSqlClient } from '@libs/sub-shared-ts/sync';
import { assert } from '@pkgs/assert-root-shared-ts/singleton';
import type { AuthServerPort } from '@pkgs/auth-root-shared-ts/auth-server-port';
import type { Clock, Timers } from '@pkgs/clock-shared-ts/types';
import type { HttpClient } from '@pkgs/http-client-shared-ts/types';
import { KvImplPostgres } from '@pkgs/kv-postgres-shared-ts/impl-postgres';
import type { ObjectStore } from '@pkgs/object-store-root-shared-ts/interface';
import { ATTR } from '@pkgs/observability-root-shared-ts/attributes';
import { bindIdentity } from '@pkgs/observability-root-shared-ts/identity-scope';
import { withSpan } from '@pkgs/observability-root-shared-ts/span';
import type { PubSub } from '@pkgs/pubsub-root-shared-ts/interface';
import type { SecretStore } from '@pkgs/secret-store-shared-ts/interface';
import {
  retryingConflicts,
  timerBackoff,
} from '@pkgs/sql-client-root-shared-ts/conflict-retry';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import { attachRequestReadScope } from '@pkgs/sql-client-root-shared-ts/statement-cache';
import type { CreateId } from '@pkgs/uuid-shared-ts/create-id';
import type { MiddlewareHandler } from 'hono';
import { notifyClientConfigChannels } from './notify-client-config-channels';

async function resolveRequestDatabaseUrl(
  secretStore: SecretStore,
  databaseUrlOverride?: string | null
): Promise<string> {
  const override = databaseUrlOverride?.trim();
  if (override !== undefined && override !== null && override.length > 0) {
    return override;
  }
  return (await secretStore.getRequired(ApiSecretName.dbUrl)).readSecretValue();
}

type PolicyLatch = { checked: boolean };

async function ensureNonProductionDatabasePolicy(
  databaseUrl: string,
  protection: DeploymentProtection,
  latch: PolicyLatch
): Promise<void> {
  if (protection === 'production') return;
  if (latch.checked) return;
  await assertNonProdDatabaseUrl(databaseUrl, {
    surface: 'api-worker',
    protection,
  });
  latch.checked = true;
}

export type RequestDbMiddlewareOptions = {
  readonly objectStore: ObjectStore;
  readonly authServer: AuthServerPort;
  readonly apiUrlOverride?: string | null | undefined;
  readonly databaseUrlOverride?: string | null | undefined;
  readonly protection: DeploymentProtection;
  readonly clock: Clock;
  readonly timers: Timers;
  readonly random: () => number;
  readonly http: HttpClient;
  readonly createId: CreateId;
  readonly desiredClientConfig: DesiredClientConfig | null;
  readonly openSqlClient: OpenSqlClient;
  readonly pubsub?: PubSub | undefined;
  readonly skipDatabaseUrlPolicy?: boolean;
  readonly authorizeSession?: (ctx: {
    readonly db: SqlClient;
    readonly accountId: string | null;
    readonly deviceId: string;
    readonly nowMs: number;
    readonly synthetic?: boolean;
  }) => Promise<void>;
};

type ClientConfigLatch = { done: boolean };

class ObservedSessionAuth extends SessionAuth {
  override async resolveAuthContext(
    db: SqlClient,
    request: Request
  ): Promise<Readonly<Record<string, unknown>>> {
    const context = await super.resolveAuthContext(db, request);
    const auth = appAuth(context);
    if (auth !== null) {
      bindIdentity({
        userId: auth.accountId ?? auth.myId,
        deviceId: auth.deviceId,
      });
    }
    return context;
  }
}

type AttachRequestDatabaseArgs = {
  readonly c: Parameters<MiddlewareHandler<ApiHonoEnv<AuthContext>>>[0];
  readonly next: Parameters<MiddlewareHandler<ApiHonoEnv<AuthContext>>>[1];
  readonly secretStore: SecretStore;
  readonly options: RequestDbMiddlewareOptions;
  readonly clientConfigLatch: ClientConfigLatch;
};

async function openObservedSqlClient(
  openSqlClient: OpenSqlClient
): Promise<SqlClient> {
  return withSpan('db.open', () => openSqlClient(), {
    [ATTR.DB_SYSTEM_NAME]: 'postgresql',
    [ATTR.CODE_FILE_PATH]:
      'libs/app-root-server-ts/src/request-db-middleware.ts',
    [ATTR.CODE_FUNCTION_NAME]: 'openObservedSqlClient',
  });
}

async function materializeClientConfigIfNeeded(
  sqlClient: SqlClient,
  options: RequestDbMiddlewareOptions,
  latch: ClientConfigLatch
): Promise<void> {
  if (latch.done || options.desiredClientConfig === null) return;
  const result = await new EnsureClientConfigMaterialized(
    sqlClient,
    options.clock
  ).execute(options.desiredClientConfig);
  latch.done = true;
  if (result.updated) {
    await notifyClientConfigChannels(
      'client-config-materialize',
      options.pubsub
    );
  }
}

async function openRequestSqlClient(
  options: RequestDbMiddlewareOptions
): Promise<SqlClient> {
  const raw = await openObservedSqlClient(options.openSqlClient);
  return attachRequestReadScope(
    retryingConflicts(
      wrapSqlClientForObservability(raw),
      timerBackoff({
        setTimeout: (fn, ms) => options.timers.setTimeout(fn, ms),
        random: options.random,
      })
    )
  );
}

function createSessionAuth(
  options: RequestDbMiddlewareOptions
): ObservedSessionAuth {
  return new ObservedSessionAuth(
    options.authServer,
    {
      clock: options.clock,
      createId: options.createId,
    },
    async (db, auth) =>
      options.authorizeSession?.({
        db,
        accountId: auth.accountId,
        deviceId: auth.deviceId,
        nowMs: options.clock.now(),
        ...(auth.synthetic === undefined ? {} : { synthetic: auth.synthetic }),
      })
  );
}

async function disconnectRequestSqlClient(sqlClient: SqlClient): Promise<void> {
  try {
    await sqlClient.disconnect();
  } catch (error: unknown) {
    await withSpan('db.disconnect', () => Promise.reject(error), {
      [ATTR.DB_SYSTEM_NAME]: 'postgresql',
      [ATTR.CODE_FILE_PATH]:
        'libs/app-root-server-ts/src/request-db-middleware.ts',
      [ATTR.CODE_FUNCTION_NAME]: 'disconnect',
    }).catch(() => undefined);
  }
}

export const READINESS_PATH = '/api/health/ready';

async function releaseRequestSqlClient(
  c: AttachRequestDatabaseArgs['c'],
  sqlClient: SqlClient
): Promise<void> {
  const closing = disconnectRequestSqlClient(sqlClient);
  let waitUntil: ((work: Promise<unknown>) => void) | undefined;
  try {
    const background = c.executionCtx;
    waitUntil = (work) => background.waitUntil(work);
  } catch {
    waitUntil = undefined;
  }
  if (waitUntil === undefined) {
    await closing;
    return;
  }
  waitUntil(closing);
}

async function attachRequestDatabase(
  args: AttachRequestDatabaseArgs
): Promise<Response | void> {
  const { c, next, options, secretStore, clientConfigLatch } = args;
  const isReadinessProbe = new URL(c.req.url).pathname === READINESS_PATH;
  const { authServer, clock, timers, createId } = options;
  const sqlClient = await openRequestSqlClient(options);
  const kv = new KvImplPostgres(sqlClient, clock.now);
  const sessionAuth = createSessionAuth(options);
  const store = {
    objectStore: options.objectStore,
    http: options.http,
    sqlClient,
    sessionAuth,
    kv,
    secretStore,
    clock,
    timers,
    createId,
    ...(options.pubsub === undefined ? {} : { pubsub: options.pubsub }),
  };
  return await apiRequestAsyncLocalStorage.run(store, async () => {
    c.set('sqlClient', sqlClient);
    c.set('sessionAuth', sessionAuth);
    c.set('authServer', authServer);
    try {
      if (!isReadinessProbe) {
        await materializeClientConfigIfNeeded(
          sqlClient,
          options,
          clientConfigLatch
        );
      }
      return await next();
    } finally {
      await releaseRequestSqlClient(c, sqlClient);
    }
  });
}

export function createRequestDbMiddleware(
  secretStore: SecretStore,
  options: RequestDbMiddlewareOptions
): MiddlewareHandler<ApiHonoEnv<AuthContext>> {
  const { databaseUrlOverride = null, protection } = options;
  const policyLatch: PolicyLatch = { checked: false };
  const clientConfigLatch: ClientConfigLatch = { done: false };
  const skipDatabasePolicy = options.skipDatabaseUrlPolicy === true;
  return async (c, next) => {
    const path = new URL(c.req.url).pathname;
    if (
      path === '/api/health' ||
      /^\/api\/observability\/v1\/(traces|logs|metrics)$/.test(path)
    ) {
      return next();
    }
    if (!skipDatabasePolicy) {
      const dbUrl = await resolveRequestDatabaseUrl(
        secretStore,
        databaseUrlOverride
      );
      assert.nonEmptyString(dbUrl, 'DATABASE_URL must be a non-empty string');
      await ensureNonProductionDatabasePolicy(dbUrl, protection, policyLatch);
    }
    return attachRequestDatabase({
      c,
      next,
      secretStore,
      options,
      clientConfigLatch,
    });
  };
}
