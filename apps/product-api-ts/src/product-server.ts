import { drainOutboxOnCron } from '@libs/app-root-server-ts/outbox-cron';
import { toHonoExecutionContext } from './worker-execution-context';
import { runWorkerHttp } from './worker-http';
import {
  corsHeadersForRequest,
  fatalConfigResponse,
  handleHealthRequest,
  handleMisroutedSsoCallback,
  hidesErrorDetail,
  preflightResponse,
} from './worker-route-responses';
import {
  businessEventDeliveryOptions,
  ensureWorkerTelemetry,
  telemetryEndpointOptions,
  type WorkerTelemetryRuntime,
} from './worker-telemetry';

// @io-wall-ok random
// @api-wall-ok

import { createServer } from '@libs/app-root-server-ts/create-server';
import { createApiObjectStore } from '@libs/app-root-server-ts/object-store';
import { openRequestDb } from '@libs/app-root-server-ts/open-request-db-postgres';
import { observeScheduledOutboxDrain } from '@libs/app-root-server-ts/outbox-health';
import type { ServerHosts } from '@libs/app-root-server-ts/server-hosts';
import { createServerHosts } from '@libs/app-root-server-ts/server-hosts';
import type { ApiWorkerEnv } from '@libs/app-root-shared-ts/env';
import {
  assertSecretsEnvBinding,
  ConfigurationError,
  postgresConnectionString,
  readAdminAccountIds,
  readBillingProviderBinding,
  readDeploymentProtection,
  readOptionalApiUrlOverride,
  readOptionalDatabaseUrlOverride,
  resolveCheckoutProvider,
  workerEnvToSecretRecord,
} from '@libs/app-root-shared-ts/env';
import { ApiSecretName } from '@libs/app-root-shared-ts/secret-names';
import { createApiSecretStore } from '@libs/app-root-shared-ts/secret-store';
import type { ServerEnv } from '@libs/app-root-shared-ts/server-env';
import type {
  ExecutionContext,
  ExportedHandler,
  ScheduledController,
} from '@libs/app-root-shared-ts/worker-handler';
import { PLUS_MEMBERSHIP_OFFER } from '@libs/billing-shared-ts/plus-membership-offer';
import { appPostgresDbScope } from '@libs/db-shared-ts/scope';
import { shippedModerationRules } from '@libs/moderation-shared-ts/moderation-rules';
import { createRoomService } from '@libs/room-app-shared-ts/create-room-service';
import { APP_AUTH_PROVIDER } from '@libs/runtime-server-ts/app-auth-provider';
import { appSubServers } from '@libs/runtime-server-ts/app-sub-servers';
import { APP } from '@libs/runtime-shared-ts/app-subs';
import { composeSubServers } from '@libs/sub-shared-ts/compose-server';
import { context, SpanKind, SpanStatusCode } from '@opentelemetry/api';
import { ThrowingCrashHandler } from '@pkgs/assert-root-shared-ts/crash-handler-throwing';
import { assert } from '@pkgs/assert-root-shared-ts/singleton';
import { AuthProviderConfigError } from '@pkgs/auth-root-shared-ts/auth-provider-module';
import {
  createConfiguredMembershipProviders,
  MembershipProviderConfigError,
  membershipSecretReader,
} from '@pkgs/billing-providers-server-ts/billing-providers';
import type { MembershipProviders } from '@pkgs/billing-root-shared-ts/providers';
import { wallClock, wallTimers } from '@pkgs/clock-shared-ts/wall';
import { createGlobalHttpClient } from '@pkgs/http-client-shared-ts/global';
import { createScopedHttpClient } from '@pkgs/http-client-shared-ts/scoped-http-client';
import { InMemoryLlmProvider } from '@pkgs/llm-root-server-ts/in-memory-llm-provider';
import { createLogger } from '@pkgs/logger-shared-ts/logger';
import { observeBackgroundWork } from '@pkgs/observability-root-server-ts/observe-background-work';
import {
  extractRequestContext,
  injectRequestHeaders,
} from '@pkgs/observability-root-server-ts/worker-worker';
import { ATTR } from '@pkgs/observability-root-shared-ts/attributes';
import { deploymentTelemetryEnvironment } from '@pkgs/observability-root-shared-ts/deployment-environment';
import { createMetric } from '@pkgs/observability-root-shared-ts/metric-contract';
import { pipelineHeartbeatContract } from '@pkgs/observability-root-shared-ts/pipeline-metrics';
import { withSpan } from '@pkgs/observability-root-shared-ts/span';
import { createHubPublisher } from '@pkgs/pubsub-websocket-server-ts/hub-publisher';
import { isSecretStoreError } from '@pkgs/secret-store-shared-ts/is-secret-store-error';
import { timerBackoff } from '@pkgs/sql-client-root-shared-ts/conflict-retry';
import { InMemoryTtsProvider } from '@pkgs/tts-root-server-ts/in-memory-tts-provider';

assert.registerCrashHandler(new ThrowingCrashHandler());

function mintWallSeed(): bigint {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  let n = 0n;
  for (const b of bytes) {
    n = (n << 8n) | BigInt(b);
  }
  return n === 0n ? 1n : n;
}

const log = createLogger({ name: 'server', now: wallClock.now });
const workerHttp = createScopedHttpClient(createGlobalHttpClient());

type App = Awaited<ReturnType<typeof createServer>>;

type BootedApp = {
  readonly app: App;
  readonly hosts: ServerHosts;
};

type BootState =
  | { readonly kind: 'pending' }
  | { readonly kind: 'ready'; readonly booted: BootedApp }
  | { readonly kind: 'fatal'; readonly reason: string };

function createBootStore() {
  let wallSeed: bigint | undefined;
  let state: BootState = { kind: 'pending' };
  let fatalLogged = false;
  let inFlight: Promise<BootedApp | null> | null = null;
  return {
    getWallSeed: () => (wallSeed ??= mintWallSeed()),
    getState: () => state,
    markFatal(reason: string): boolean {
      state = { kind: 'fatal', reason };
      const shouldLog = !fatalLogged;
      fatalLogged = true;
      return shouldLog;
    },
    ensure(load: () => Promise<BootedApp | null>): Promise<BootedApp | null> {
      if (state.kind === 'ready') return Promise.resolve(state.booted);
      if (state.kind === 'fatal') return Promise.resolve(null);
      if (inFlight !== null) return inFlight;
      const pending = load()
        .then((booted) => {
          if (booted !== null) state = { kind: 'ready', booted };
          return booted;
        })
        .finally(() => {
          if (inFlight === pending) inFlight = null;
        });
      inFlight = pending;
      return pending;
    },
  };
}

const bootStore = createBootStore();

function observedFetch(
  input: RequestInfo | URL,
  init?: RequestInit
): Promise<Response> {
  return withSpan(
    'http.client.request',
    () => {
      const headers = new Headers(init?.headers);
      injectRequestHeaders(headers);
      return workerHttp.fetch(input, { ...init, headers });
    },
    { [ATTR.HTTP_REQUEST_METHOD]: init?.method ?? 'GET' },
    { kind: SpanKind.CLIENT }
  );
}

function latchFatal(reason: string): void {
  if (bootStore.markFatal(reason)) {
    log.error('api fatal: refusing to serve', { reason });
  }
}

async function createMembershipBilling(
  env: ApiWorkerEnv,
  secretStore: ReturnType<typeof createApiSecretStore>
): Promise<MembershipProviders | null> {
  try {
    return await createConfiguredMembershipProviders({
      env: {
        readSecret: membershipSecretReader(secretStore),
        offer: PLUS_MEMBERSHIP_OFFER,
        now: wallClock.now,
        fetch: observedFetch,
      },
      chooseCheckout: (configured) =>
        resolveCheckoutProvider(readBillingProviderBinding(env), configured),
    });
  } catch (error) {
    if (error instanceof MembershipProviderConfigError) {
      throw new ConfigurationError(error.message);
    }
    throw error;
  }
}

async function openSqlClientForBoot(
  env: ApiWorkerEnv,
  secretStore: ReturnType<typeof createApiSecretStore>,
  databaseUrlOverride: ReturnType<typeof readOptionalDatabaseUrlOverride>,
  dbScope: ReturnType<typeof appPostgresDbScope>
) {
  const override = databaseUrlOverride?.trim();
  const url =
    override !== undefined && override.length > 0
      ? override
      : (await secretStore.getRequired(ApiSecretName.dbUrl)).readSecretValue();
  const opened = await openRequestDb(
    postgresConnectionString(env, url),
    dbScope
  );
  return opened.sqlClient;
}

function buildServerEnv(args: {
  readonly env: ApiWorkerEnv;
  readonly secretStore: ReturnType<typeof createApiSecretStore>;
  readonly objectStore: Awaited<ReturnType<typeof createApiObjectStore>>;
  readonly billing: MembershipProviders | null;
  readonly dbScope: ReturnType<typeof appPostgresDbScope>;
  readonly serverUrl: ReturnType<typeof readOptionalApiUrlOverride>;
  readonly databaseUrlOverride: ReturnType<
    typeof readOptionalDatabaseUrlOverride
  >;
  readonly localStack: boolean;
}): ServerEnv {
  const {
    env,
    secretStore,
    objectStore,
    billing,
    dbScope,
    serverUrl,
    databaseUrlOverride,
    localStack,
  } = args;
  return {
    clock: wallClock,
    timers: wallTimers,
    createId: () => crypto.randomUUID(),
    random: () => Math.random(),
    seed: bootStore.getWallSeed(),
    openSqlClient: () =>
      openSqlClientForBoot(env, secretStore, databaseUrlOverride, dbScope),
    events:
      env.PUBSUB_HUB === undefined ? null : createHubPublisher(env.PUBSUB_HUB),
    kv: null,
    blob: objectStore,
    billing,
    tts: localStack ? new InMemoryTtsProvider() : null,
    llm: localStack ? new InMemoryLlmProvider() : null,
    secrets: secretStore,
    auth: APP_AUTH_PROVIDER,
    moderation: shippedModerationRules(),
    protection: readDeploymentProtection(env),
    adminAccountIds: readAdminAccountIds(env),
    serverUrl,
    ...telemetryEndpointOptions(env),
    ...businessEventDeliveryOptions(env, workerHttp, wallTimers),
    observabilityCollectorToken:
      env.OBSERVABILITY_COLLECTOR_TOKEN?.trim() || null,
    observabilityCollectorUser:
      env.OBSERVABILITY_COLLECTOR_USER?.trim() || null,
    skipDatabaseUrlPolicy: false,
    fetch: observedFetch,
  };
}

async function bootApp(env: ApiWorkerEnv): Promise<BootedApp> {
  const secretsEnv = assertSecretsEnvBinding(env);
  const secretStore = createApiSecretStore(
    workerEnvToSecretRecord(env),
    wallClock.now
  );
  const objectStore = await createApiObjectStore(secretStore, {
    secretsEnv,
    now: wallClock.now,
    http: workerHttp,
  });
  const dbScope = appPostgresDbScope();
  const serverUrl = readOptionalApiUrlOverride(env);
  const databaseUrlOverride = readOptionalDatabaseUrlOverride(env);
  const localStack = env['LOCALHOST_STACK'] === '1';
  const billing = await createMembershipBilling(env, secretStore);
  if (billing === null) {
    log.warn('no billing provider configured; billing routes will return 503');
  }

  const serverEnv = buildServerEnv({
    env,
    secretStore,
    objectStore,
    billing,
    dbScope,
    serverUrl,
    databaseUrlOverride,
    localStack,
  });
  const rooms = createRoomService(env.ROOM);
  const hosts = createServerHosts();
  const app = await createServer(serverEnv, {
    rooms,
    hosts,
    app: APP,
    servers: composeSubServers(
      appSubServers({
        billing,
        rooms,
        externalReads: hosts.externalReads.current,
      })
    ),
  });
  return { app, hosts };
}

function ensureApp(env: ApiWorkerEnv): Promise<BootedApp | null> {
  return bootStore.ensure(async () => {
    try {
      return await bootApp(env);
    } catch (err: unknown) {
      if (
        err instanceof ConfigurationError ||
        err instanceof AuthProviderConfigError ||
        isSecretStoreError(err)
      ) {
        latchFatal(err instanceof Error ? err.message : String(err));
        return null;
      }
      throw err;
    }
  });
}

async function handleWorkerFetch(
  request: Request,
  env: ApiWorkerEnv,
  ctx: ExecutionContext
): Promise<Response> {
  const url = new URL(request.url);

  const health = handleHealthRequest(request, url.pathname);
  if (health !== null) return health;

  const ssoBounce = handleMisroutedSsoCallback(request, env);
  if (ssoBounce !== null) return ssoBounce;

  if (request.method === 'OPTIONS') {
    return preflightResponse(request);
  }

  const booted = await ensureApp(env);
  if (booted === null) {
    const state = bootStore.getState();
    const reason = state.kind === 'fatal' ? state.reason : 'unknown';
    return fatalConfigResponse(request, env, reason);
  }
  return booted.app.fetch(request, env, toHonoExecutionContext(ctx));
}

type TraceInputs = {
  readonly request: Request;
  readonly env: ApiWorkerEnv;
  readonly ctx: ExecutionContext;
  readonly telemetry: WorkerTelemetryRuntime;
  readonly trace: { traceId?: string };
};

function traceFetch({
  request,
  env,
  ctx,
  telemetry,
  trace,
}: TraceInputs): Promise<Response> {
  const parent = extractRequestContext(request.headers);
  return context.with(parent, () =>
    withSpan(
      'worker.fetch',
      async (span) => {
        trace.traceId = span.spanContext().traceId;
        const response = await handleWorkerFetch(
          request,
          env,
          observedExecutionContext(ctx, telemetry)
        );
        span.setAttribute(ATTR.HTTP_RESPONSE_STATUS_CODE, response.status);
        if (response.status >= 500) {
          span.setStatus({ code: SpanStatusCode.ERROR });
        }
        return response;
      },
      {
        [ATTR.HTTP_REQUEST_METHOD]: request.method,
        [ATTR.CODE_FILE_PATH]: 'apps/product-api-ts/src/product-server.ts',
        [ATTR.CODE_FUNCTION_NAME]: 'fetch',
      },
      { kind: SpanKind.SERVER }
    )
  );
}

function observedExecutionContext(
  ctx: ExecutionContext,
  telemetry: WorkerTelemetryRuntime
): ExecutionContext {
  return {
    waitUntil: (work) =>
      ctx.waitUntil(observeBackgroundWork(work, telemetry.forceFlush)),
    passThroughOnException: () => ctx.passThroughOnException(),
  };
}

function handleFetchError(
  request: Request,
  env: ApiWorkerEnv,
  err: unknown,
  traceId: string | undefined
): Response {
  const message = err instanceof Error ? err.message : String(err);
  if (err instanceof ConfigurationError) {
    latchFatal(message);
    return fatalConfigResponse(request, env, message);
  }
  log.error('top-level handler error', { error: err });
  if (!hidesErrorDetail(env)) throw err;

  if (request.method === 'OPTIONS') {
    return preflightResponse(request);
  }

  return new Response(
    JSON.stringify({
      error: 'Internal server error',
      ...(hidesErrorDetail(env) || traceId === undefined ? {} : { traceId }),
    }),
    {
      status: 500,
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store',
        ...corsHeadersForRequest(request),
      },
    }
  );
}

const workerImplementation = {
  async fetch(
    request: Request,
    env: ApiWorkerEnv,
    ctx: ExecutionContext
  ): Promise<Response> {
    const trace: { traceId?: string } = {};
    let telemetry: WorkerTelemetryRuntime = {
      flushWith: () => undefined,
      forceFlush: async () => undefined,
    };
    try {
      telemetry = ensureWorkerTelemetry(
        env,
        () => crypto.randomUUID(),
        workerHttp
      );
      return await traceFetch({ request, env, ctx, telemetry, trace });
    } catch (err: unknown) {
      return handleFetchError(request, env, err, trace.traceId);
    } finally {
      telemetry.flushWith(ctx.waitUntil.bind(ctx));
    }
  },

  async scheduled(
    _controller: ScheduledController,
    env: ApiWorkerEnv,
    ctx: ExecutionContext
  ): Promise<void> {
    const telemetry = ensureWorkerTelemetry(
      env,
      () => crypto.randomUUID(),
      workerHttp
    );
    const environment = deploymentTelemetryEnvironment(
      env.DEPLOYMENT_ENVIRONMENT
    );
    createMetric(pipelineHeartbeatContract(environment))(1, {
      [ATTR.DEPLOYMENT_ENVIRONMENT_NAME]: environment,
    });
    try {
      await withSpan(
        'outbox.drain',
        async () => {
          const processed = await observeScheduledOutboxDrain(async () => {
            const booted = await ensureApp(env);
            if (booted === null)
              throw new ConfigurationError(
                'Cannot drain outbox: application boot failed'
              );
            return drainOutboxOnCron(env, {
              hosts: booted.hosts,
              http: workerHttp,
              clock: wallClock,
              createId: () => crypto.randomUUID(),
              backoff: timerBackoff({
                setTimeout: (fn, ms) => wallTimers.setTimeout(fn, ms),
                random: () => Math.random(),
              }),
            });
          });
          if (processed > 0) log.info('outbox cron drained', { processed });
        },
        {
          [ATTR.CODE_FILE_PATH]: 'apps/product-api-ts/src/product-server.ts',
          [ATTR.CODE_FUNCTION_NAME]: 'scheduled',
        }
      );
    } catch (err: unknown) {
      log.error('outbox cron drain failed', { error: err });
      if (!hidesErrorDetail(env)) throw err;
    } finally {
      telemetry.flushWith(ctx.waitUntil.bind(ctx));
    }
  },
} satisfies ExportedHandler<ApiWorkerEnv>;

export default {
  ...workerImplementation,
  fetch(request, env, ctx) {
    return runWorkerHttp(workerHttp, env, ctx, (context) =>
      workerImplementation.fetch(request, env, context)
    );
  },
  scheduled(controller, env, ctx) {
    return runWorkerHttp(workerHttp, env, ctx, (context) =>
      workerImplementation.scheduled(controller, env, context)
    );
  },
} satisfies ExportedHandler<ApiWorkerEnv>;
