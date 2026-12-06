import type { ApiWorkerEnv } from '@libs/app-root-shared-ts/env';
import { SERVER_SERVICE_NAME } from '@libs/observability-shared-ts/service-names';
import { serviceName } from '@libs/product-identity-shared-ts/technical-names';
import type { Timers } from '@pkgs/clock-shared-ts/types';
import {
  monotonicClock,
  wallClock,
  wallTimers,
} from '@pkgs/clock-shared-ts/wall';
import type { HttpClient } from '@pkgs/http-client-shared-ts/types';
import { createLogger } from '@pkgs/logger-shared-ts/logger';
import { createBusinessEventDelivery } from '@pkgs/observability-root-server-ts/event-delivery';
import {
  createWorkerMetrics,
  createWorkerTelemetry,
} from '@pkgs/observability-root-server-ts/worker-worker';
import { ATTR } from '@pkgs/observability-root-shared-ts/attributes';
import { deploymentTelemetryEnvironment } from '@pkgs/observability-root-shared-ts/deployment-environment';
import { createMetric } from '@pkgs/observability-root-shared-ts/metric-contract';
import { otlpAuthorization } from '@pkgs/observability-root-shared-ts/otlp-auth';
import { OUTBOX_DRAIN_RUNS_METRIC } from '@pkgs/observability-root-shared-ts/outbox-metrics';
import {
  PIPELINE_HEARTBEAT_METRIC,
  pipelineHeartbeatContract,
} from '@pkgs/observability-root-shared-ts/pipeline-metrics';
import { createOnceCell } from './once-cell';

export const ROOM_SERVICE_NAME = serviceName('room-server');

export function isDeployed(env: {
  readonly DEPLOYMENT_PROTECTION?: string;
}): boolean {
  return Boolean(env.DEPLOYMENT_PROTECTION?.trim());
}

type CollectorEnv = {
  readonly DEPLOYMENT_PROTECTION?: string;
  readonly OBSERVABILITY_ENABLED?: string;
};

export function collector(
  env: CollectorEnv,
  url: string | undefined
): string | undefined {
  if (env.OBSERVABILITY_ENABLED?.trim() === '0') return undefined;
  const trimmed = url?.trim();
  return trimmed === undefined || trimmed.length === 0 ? undefined : trimmed;
}

export function localMetricsCollector(
  env: CollectorEnv,
  url: string | undefined
): string | undefined {
  return isDeployed(env) ? undefined : collector(env, url);
}

export type WorkerTelemetryRuntime = {
  readonly forceFlush: () => Promise<void>;
  readonly flushWith: (waitUntil: (promise: Promise<unknown>) => void) => void;
};

const workerTelemetryCell = createOnceCell<WorkerTelemetryRuntime>();

function trailRecordOptions(env: ApiWorkerEnv) {
  if (!isDeployed(env)) return {};
  const trail = createLogger({
    name: 'trail',
    level: 'info',
    now: wallClock.now,
  });
  return {
    trailRecords: (record: { readonly trail: string }) =>
      trail.info(record.trail, record),
  };
}

export function businessEventDeliveryOptions(
  env: ApiWorkerEnv,
  http: HttpClient,
  timers: Timers
) {
  const logsUrl = collector(env, env.OBSERVABILITY_LOGS_URL);
  if (logsUrl === undefined) return {};
  const authorization = otlpAuthorization({
    user: env.OBSERVABILITY_COLLECTOR_USER,
    token: env.OBSERVABILITY_COLLECTOR_TOKEN,
  });
  const deliverBusinessEvent = createBusinessEventDelivery(
    {
      serviceName: SERVER_SERVICE_NAME,
      serviceVersion: env.BUILD_SHA?.trim() || 'development',
      buildSha: env.BUILD_SHA?.trim() || 'development',
      environment: deploymentTelemetryEnvironment(env.DEPLOYMENT_ENVIRONMENT),
      logsUrl,
      ...(authorization === undefined
        ? {}
        : { otlpHeaders: { Authorization: authorization } }),
    },
    http,
    timers
  );
  return deliverBusinessEvent === undefined ? {} : { deliverBusinessEvent };
}

const NO_TELEMETRY: WorkerTelemetryRuntime = {
  flushWith: () => undefined,
  forceFlush: async () => undefined,
};

export function ensureWorkerTelemetry(
  env: ApiWorkerEnv,
  createId: () => string,
  http: HttpClient
): WorkerTelemetryRuntime {
  return workerTelemetryCell.get(() =>
    buildWorkerTelemetry(env, createId, http)
  );
}

function telemetryIsDisabled(env: ApiWorkerEnv): boolean {
  const collectorUrl = collector(env, env.OBSERVABILITY_COLLECTOR_URL);
  return (
    env.OBSERVABILITY_ENABLED?.trim() === '0' ||
    (collectorUrl === undefined && !isDeployed(env))
  );
}

function buildWorkerTelemetry(
  env: ApiWorkerEnv,
  createId: () => string,
  http: HttpClient
): WorkerTelemetryRuntime {
  if (telemetryIsDisabled(env)) return NO_TELEMETRY;
  const collectorUrl = collector(env, env.OBSERVABILITY_COLLECTOR_URL);
  const buildSha = env.BUILD_SHA?.trim() || 'development';
  const authorization = otlpAuthorization({
    user: env.OBSERVABILITY_COLLECTOR_USER,
    token: env.OBSERVABILITY_COLLECTOR_TOKEN?.trim(),
  });
  const logsUrl = collector(env, env.OBSERVABILITY_LOGS_URL);
  const metricsUrl = localMetricsCollector(env, env.OBSERVABILITY_METRICS_URL);
  const instanceId = createId();
  return createWorkerTelemetry({
    monotonicNow: monotonicClock.now,
    performanceTimers: wallTimers,
    syncCohort: () => 'server',
    http,
    timers: wallTimers,
    instanceId,
    serviceName: SERVER_SERVICE_NAME,
    serviceVersion: buildSha,
    environment: deploymentTelemetryEnvironment(env.DEPLOYMENT_ENVIRONMENT),
    buildSha,
    ...(collectorUrl === undefined ? {} : { otlpUrl: collectorUrl }),
    ...trailRecordOptions(env),
    ...(logsUrl === undefined ? {} : { logsUrl }),
    ...(metricsUrl === undefined ? {} : { metricsUrl }),
    ...(authorization === undefined
      ? {}
      : { otlpHeaders: { Authorization: authorization } }),
  });
}

export function telemetryEndpointOptions(env: ApiWorkerEnv) {
  return {
    observabilityCollectorUrl:
      collector(env, env.OBSERVABILITY_COLLECTOR_URL) ?? null,
    observabilityLogsUrl: collector(env, env.OBSERVABILITY_LOGS_URL) ?? null,
    observabilityMetricsUrl:
      collector(env, env.OBSERVABILITY_METRICS_URL) ?? null,
    observabilityEnvironment: deploymentTelemetryEnvironment(
      env.DEPLOYMENT_ENVIRONMENT
    ),
  };
}

const scheduledMetrics =
  createOnceCell<ReturnType<typeof buildScheduledMetrics>>();

export function recordScheduledHeartbeat(env: ApiWorkerEnv, http: HttpClient) {
  const environment = deploymentTelemetryEnvironment(
    env.DEPLOYMENT_ENVIRONMENT
  );
  if (!isDeployed(env)) {
    createMetric(pipelineHeartbeatContract(environment))(1, {
      [ATTR.DEPLOYMENT_ENVIRONMENT_NAME]: environment,
    });
    return undefined;
  }
  const url = collector(env, env.OBSERVABILITY_METRICS_URL);
  if (url === undefined) return undefined;
  const metrics = scheduledMetrics.get(() =>
    buildScheduledMetrics(env, http, url)
  );
  metrics.recordHeartbeat();
  return metrics;
}

function buildScheduledMetrics(
  env: ApiWorkerEnv,
  http: HttpClient,
  url: string
) {
  const environment = deploymentTelemetryEnvironment(
    env.DEPLOYMENT_ENVIRONMENT
  );
  const authorization = otlpAuthorization({
    user: env.OBSERVABILITY_COLLECTOR_USER,
    token: env.OBSERVABILITY_COLLECTOR_TOKEN,
  });
  const { meter, forceFlush } = createWorkerMetrics({
    url,
    headers:
      authorization === undefined ? {} : { Authorization: authorization },
    http,
    timers: wallTimers,
    environment,
    serviceName: SERVER_SERVICE_NAME,
    instanceId: 'scheduled',
  });
  const heartbeat = meter.createCounter(
    PIPELINE_HEARTBEAT_METRIC.name,
    PIPELINE_HEARTBEAT_METRIC
  );
  const runs = meter.createCounter(
    OUTBOX_DRAIN_RUNS_METRIC.name,
    OUTBOX_DRAIN_RUNS_METRIC
  );
  const dimensions = { [ATTR.DEPLOYMENT_ENVIRONMENT_NAME]: environment };
  return {
    recordHeartbeat: () => heartbeat.add(1, dimensions),
    recordDrain: (outcome: 'success' | 'failure') =>
      runs.add(1, { ...dimensions, 'app.outcome': outcome }),
    forceFlush,
  };
}
