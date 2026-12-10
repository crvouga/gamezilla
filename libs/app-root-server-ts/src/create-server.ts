import type { DesiredClientConfig } from '@libs/app-config-server-ts/ensure-client-config-materialized';
import { DEFAULT_BILLING_GRACE_PERIOD_MS } from '@libs/app-config-shared-ts/client-config-defaults';
import type { FeatureFlagOverrides } from '@libs/app-config-shared-ts/feature-flags';
import {
  API_PATH_PREFIX,
  createAuthProvider,
} from '@libs/app-root-shared-ts/auth-provider';
import { apiCors } from '@libs/app-root-shared-ts/cors';
import { apiRequestAsyncLocalStorage } from '@libs/app-root-shared-ts/request-scope';
import type { ServerEnv } from '@libs/app-root-shared-ts/server-env';
import { AuthApiRoutes } from '@libs/auth-server-ts/auth-routes';
import { registerChangedAuthUserConsumer } from '@libs/auth-server-ts/changed-auth-user-consumer';
import {
  recordReleasedProviderToken,
  registerProviderTokenRevocationConsumer,
} from '@libs/auth-server-ts/provider-token-revocation';
import { registerAccountDeletionConsumers } from '@libs/auth-shared-ts/account-deletion-consumers';
import type { ApiHonoEnv } from '@libs/auth-shared-ts/api-hono-env';
import type { AuthContext } from '@libs/auth-shared-ts/types';
import { UnauthorizedError } from '@libs/auth-shared-ts/unauthorized-error';
import { permissionPolicyForAdmins } from '@libs/permissions-shared-ts/permission-policy';
import { setServerPubSub } from '@libs/pubsub-server-ts/server-pubsub';
import type { ComposedSubs } from '@libs/sub-shared-ts/compose';
import type { ComposedSubServers } from '@libs/sub-shared-ts/compose-server';
import { SpanStatusCode } from '@opentelemetry/api';
import { ForbiddenError } from '@pkgs/assert-root-shared-ts/forbidden-error';
import { assert } from '@pkgs/assert-root-shared-ts/singleton';
import { ValidationError } from '@pkgs/assert-root-shared-ts/validation-error';
import type { AuthProvider } from '@pkgs/auth-root-shared-ts/auth-provider-module';
import { createLlmAppFromBindings } from '@pkgs/llm-openai-server-ts/create-llm-app-from-bindings';
import { createLogger } from '@pkgs/logger-shared-ts/logger';
import { currentCorrelation } from '@pkgs/observability-root-shared-ts/correlation';
import { activeSpan } from '@pkgs/observability-root-shared-ts/span';
import { createTtsAppFromBindings } from '@pkgs/tts-elevenlabs-server-ts/create-tts-app-from-bindings';
import { prepareTurnGames } from '@pkgs/turn-game-shared-ts/game-rules';
import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { mountBrowserTelemetryIngress } from './browser-telemetry-ingress';
import { changedAuthUserOutbox } from './changed-auth-user-outbox';
import { createDailyBugReportLimitApp } from './daily-bug-report-limit-route';
import { createExternalEventHost } from './external-event-host';
import { createHealthApp } from './health-route';
import { notifyUserChannels } from './notify-user-channels';
import { setOutboxConsumerRegistry } from './outbox-drain';
import { createPubSubApp } from './pubsub-route';
import { createRequestDbMiddleware } from './request-db-middleware';
import {
  createRequestTelemetryMiddleware,
  takeRequestTraceId,
} from './request-telemetry';
import { createRoomApp } from './room-route';
import type { ServerHosts } from './server-hosts';
import { createServerHosts } from './server-hosts';
import { createSyncApp } from './sync-app';
import { registerTelemetryConsumers } from './telemetry-consumers';

function createAppLogger(env: ServerEnv) {
  return createLogger({ name: 'server:app', now: env.clock.now });
}

function isAssertionFailure(err: unknown): err is {
  message: string;
  context?: Record<string, unknown>;
} {
  return (
    err !== null &&
    typeof err === 'object' &&
    '__assertion_failure' in err &&
    'message' in err
  );
}

type ApiErrorContext = {
  req: { raw: Request };
  json: (body: { error: string; traceId?: string }, status: number) => Response;
};

function expectedApiError(err: unknown, c: ApiErrorContext): Response | null {
  if (err instanceof ForbiddenError) {
    return c.json({ error: err.message }, 403);
  }
  if (err instanceof UnauthorizedError) {
    return c.json({ error: err.message }, 401);
  }
  if (err instanceof ValidationError) {
    return c.json({ error: err.message }, 400);
  }
  if (err instanceof HTTPException) {
    return c.json({ error: err.message }, err.status);
  }
  return null;
}

function traceIdField(
  exposeTraceId: boolean,
  traceId: string | undefined
): { traceId?: string } {
  return exposeTraceId && traceId !== undefined ? { traceId } : {};
}

function recordAssertionFailure(
  err: { message: string; context?: Record<string, unknown> },
  log: ReturnType<typeof createAppLogger>
): void {
  activeSpan()?.recordException(new Error(err.message));
  log.error('assertion failure', {
    error: err.message,
    context: err.context,
  });
}

function recordHandlerError(
  err: unknown,
  log: ReturnType<typeof createAppLogger>
): string {
  const message = err instanceof Error ? err.message : 'Internal server error';
  const span = activeSpan();
  span?.recordException(err instanceof Error ? err : new Error(String(err)));
  span?.setStatus({ code: SpanStatusCode.ERROR, message });
  log.error('handler error', {
    error: err instanceof Error ? err.message : String(err),
  });
  return message;
}

function createApiErrorHandler(
  log: ReturnType<typeof createAppLogger>,
  exposeTraceId: boolean
) {
  return (err: unknown, c: ApiErrorContext) => {
    const requestTraceId = takeRequestTraceId(c.req.raw);
    const expected = expectedApiError(err, c);
    if (expected !== null) return expected;
    if (isAssertionFailure(err)) {
      recordAssertionFailure(err, log);
      return c.json(
        {
          error: 'Internal server error',
          ...traceIdField(exposeTraceId, requestTraceId),
        },
        500
      );
    }
    const message = recordHandlerError(err, log);
    const traceId = currentCorrelation().traceId ?? requestTraceId;
    return c.json(
      {
        error: message,
        ...traceIdField(exposeTraceId, traceId),
      },
      500
    );
  };
}

async function createTtsAppForServer(env: ServerEnv) {
  const log = createAppLogger(env);
  const result = await createTtsAppFromBindings({
    secretStore: env.secrets,
    objectStore: env.blob,
    publicPathPrefix: '/api',
    fetch: env.fetch,
    requireAuth: async (req) => {
      const s = apiRequestAsyncLocalStorage.getStore();
      assert.defined(s, 'tts auth: request store missing');
      await s.sessionAuth.resolveAuthContext(s.sqlClient, req);
    },
    ...(env.tts !== null ? { provider: env.tts } : {}),
  });
  if (!result.configured) {
    log.warn('ELEVEN_LABS_API_KEY missing; TTS routes will return 503');
  }
  return result;
}

async function createLlmAppForServer(env: ServerEnv) {
  const log = createAppLogger(env);
  const result = await createLlmAppFromBindings({
    secretStore: env.secrets,
    http: { fetch: env.fetch },
    getKv: () => {
      const s = apiRequestAsyncLocalStorage.getStore();
      assert.defined(s, 'llm kv: request store missing');
      return s.kv;
    },
    requireAuth: async (req) => {
      const s = apiRequestAsyncLocalStorage.getStore();
      assert.defined(s, 'llm auth: request store missing');
      await s.sessionAuth.resolveAuthContext(s.sqlClient, req);
    },
    ...(env.llm !== null ? { provider: env.llm } : {}),
  });
  if (!result.configured) {
    log.warn(
      'OPENAI_API_KEY / OPENAI_BASE_URL missing; LLM routes will return 503'
    );
  }
  return result;
}

function pubsubUrlForClientConfig(hasPublisher: boolean): string | null {
  return hasPublisher ? `${API_PATH_PREFIX}/pubsub` : null;
}

function buildDesiredClientConfig(args: {
  readonly auth: AuthProvider;
  readonly billingConfigured: boolean;
  readonly ttsConfigured: boolean;
  readonly llmConfigured: boolean;
  readonly adminAccountIds: readonly string[];
  readonly featureFlags: FeatureFlagOverrides;
  readonly hasPublisher: boolean;
}): DesiredClientConfig {
  const { auth } = args;
  const pubsubUrl = pubsubUrlForClientConfig(args.hasPublisher);
  return {
    google: auth.signInMethods.includes('google'),
    apple: auth.signInMethods.includes('apple'),
    billing: args.billingConfigured,
    tts: args.ttsConfigured,
    llm: args.llmConfigured,
    googleWebClientId: null,
    pubsubUrl,
    kind: 'complete',
    permissionPolicy: permissionPolicyForAdmins(args.adminAccountIds),
    billingGracePeriodMs: DEFAULT_BILLING_GRACE_PERIOD_MS,
    featureFlags: args.featureFlags,
  };
}

function createSyncAppMount(
  env: ServerEnv,
  app: ComposedSubs,
  args: CreateServerArgs,
  hosts: ServerHosts
) {
  return createSyncApp({
    app,
    outboxConsumers: args.servers.outboxConsumers,
    authorizeServerMutation: args.servers.authorizeMutation,
    queryRunners: args.servers.queryRunners,
    executors: args.servers.mutationExecutors,
    timers: env.timers,
    hosts,
    ...(env.events === null ? {} : { pubsub: env.events }),
    ...(args.rooms === undefined ? {} : { rooms: args.rooms }),
    now: () => env.clock.now(),
    createId: env.createId,
    moderation: env.moderation,
    ...(env.protection === 'production' ? {} : { strictQueryLimits: true }),
  });
}

function mountAuthHandler(
  shell: Hono<ApiHonoEnv<AuthContext>>,
  auth: AuthProvider
): void {
  const handler = auth.handler;
  if (handler === undefined) return;
  shell.all(`${handler.pathPrefix}/*`, (c) => handler.fetch(c.req.raw));
}

function mountSubRouters(
  shell: Hono<ApiHonoEnv<AuthContext>>,
  args: {
    readonly env: ServerEnv;
    readonly auth: AuthProvider;
    readonly servers: ComposedSubServers;
  }
): void {
  const { env, auth, servers } = args;
  const subRouters = servers.routers({
    authServer: auth.server,
    getSqlClient: () => {
      const store = apiRequestAsyncLocalStorage.getStore();
      assert.defined(store, 'sub routes: request store missing');
      return store.sqlClient;
    },
    clock: env.clock,
    createId: env.createId,
  });
  for (const router of subRouters) shell.route('/', router);
}

function createServerRouter(args: {
  readonly env: ServerEnv;
  readonly auth: AuthProvider;
  readonly desiredClientConfig: DesiredClientConfig | null;
  readonly servers: ComposedSubServers;
  readonly tts: Awaited<ReturnType<typeof createTtsAppForServer>>;
  readonly llm: Awaited<ReturnType<typeof createLlmAppForServer>>;
  readonly sync: Awaited<ReturnType<typeof createSyncApp>>;
  readonly log: ReturnType<typeof createAppLogger>;
}) {
  const { env, auth, desiredClientConfig, servers, tts, llm, sync, log } = args;
  const { secrets, protection } = env;

  const shell = new Hono<ApiHonoEnv<AuthContext>>()
    .use('*', createRequestTelemetryMiddleware(env.clock.now))
    .use('*', apiCors)
    .use(
      '*',
      createRequestDbMiddleware(secrets, {
        objectStore: env.blob,
        authServer: auth.server,
        authorizeSession: servers.authorizeSession,
        apiUrlOverride: env.serverUrl,
        protection,
        clock: env.clock,
        timers: env.timers,
        random: env.random,
        http: { fetch: env.fetch },
        createId: env.createId,
        desiredClientConfig,
        openSqlClient: env.openSqlClient,
        ...(env.events === null ? {} : { pubsub: env.events }),
        ...(env.skipDatabaseUrlPolicy ? { skipDatabaseUrlPolicy: true } : {}),
      })
    )
    .route('/', createHealthApp({ clock: env.clock, timers: env.timers }));
  mountBrowserTelemetryIngress(shell, env);
  mountAuthHandler(shell, auth);
  shell
    .route(
      '/',
      new AuthApiRoutes(env.clock, env.createId, (userIds) =>
        notifyUserChannels(userIds, 'auth-domain-write', {
          pubsub: env.events ?? undefined,
        })
      ).build()
    )
    .route('/', sync)
    .route('/', createPubSubApp(servers, env.events ?? undefined))
    .route('/', tts.app)
    .route('/', llm.app)
    .route('/', createRoomApp(servers.roomGrants))
    .route('/', createDailyBugReportLimitApp());

  mountSubRouters(shell, { env, auth, servers });
  return shell.onError(createApiErrorHandler(log, protection !== 'production'));
}

export type CreateServerArgs = {
  readonly hosts?: ServerHosts;
  readonly clientConfigOwner?: 'this-server' | 'external';
  readonly rooms?: import('@pkgs/room-root-shared-ts/room-service').RoomServicePort;
  readonly app: ComposedSubs;
  readonly servers: ComposedSubServers;
};

function registerAuthConsumers(
  servers: ComposedSubServers,
  auth: AuthProvider
): void {
  registerAccountDeletionConsumers(servers.outboxConsumers, auth.server);
  registerChangedAuthUserConsumer(servers.outboxConsumers, auth.server);
  registerProviderTokenRevocationConsumer(servers.outboxConsumers, auth);
}

function installServerHosts(
  env: ServerEnv,
  args: CreateServerArgs
): ServerHosts {
  setServerPubSub(env.events ?? undefined);
  const hosts = args.hosts ?? createServerHosts();
  hosts.externalEvents.install(
    createExternalEventHost({
      declarations: args.servers.externalEventHandlers,
      now: () => env.clock.now(),
      createId: env.createId,
    })
  );
  return hosts;
}

function startServerModules(
  env: ServerEnv,
  args: CreateServerArgs,
  hosts: ServerHosts
) {
  return Promise.all([
    createAuthProvider({
      module: env.auth,
      secretStore: env.secrets,
      apiUrlOverride: env.serverUrl,
      protection: env.protection,
      clock: env.clock,
      createId: env.createId,
      http: { fetch: env.fetch },
      onUserChanged: changedAuthUserOutbox({
        outboxConsumers: args.servers.outboxConsumers,
        clock: env.clock,
        createId: env.createId,
      }),
      onProviderTokenReleased: recordReleasedProviderToken({
        clock: env.clock,
        createId: env.createId,
      }),
    }),
    createTtsAppForServer(env),
    createLlmAppForServer(env),
    createSyncAppMount(env, args.app, args, hosts),
    prepareTurnGames(args.app.turnGames),
  ]);
}

function resolveDesiredClientConfig(
  env: ServerEnv,
  args: CreateServerArgs,
  modules: {
    readonly auth: AuthProvider;
    readonly tts: { readonly configured: boolean };
    readonly llm: { readonly configured: boolean };
  }
): DesiredClientConfig | null {
  if (args.clientConfigOwner === 'external') return null;
  return buildDesiredClientConfig({
    auth: modules.auth,
    billingConfigured: env.billing !== null,
    ttsConfigured: modules.tts.configured,
    llmConfigured: modules.llm.configured,
    adminAccountIds: env.adminAccountIds ?? [],
    featureFlags: env.featureFlags ?? {},
    hasPublisher: env.events !== null,
  });
}

export async function createServer(env: ServerEnv, args: CreateServerArgs) {
  const log = createAppLogger(env);
  registerTelemetryConsumers(args.servers, env);
  setOutboxConsumerRegistry(args.servers.outboxConsumers, args.app.topicMap);

  const hosts = installServerHosts(env, args);
  const [auth, tts, llm, sync] = await startServerModules(env, args, hosts);

  registerAuthConsumers(args.servers, auth);
  const desiredClientConfig = resolveDesiredClientConfig(env, args, {
    auth,
    tts,
    llm,
  });

  return new Hono().route(
    API_PATH_PREFIX,
    createServerRouter({
      env,
      auth,
      desiredClientConfig,
      servers: args.servers,
      tts,
      llm,
      sync,
      log,
    })
  );
}
