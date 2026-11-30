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
import { createWorkerTelemetry } from '@pkgs/observability-root-server-ts/worker-worker';
import { deploymentTelemetryEnvironment } from '@pkgs/observability-root-shared-ts/deployment-environment';
import { otlpAuthorization } from '@pkgs/observability-root-shared-ts/otlp-auth';

export const ROOM_SERVICE_NAME = serviceName('room-server');

/**
 * A deployed Worker (the env file's protection is stamped on it) keeps its
 * trail in Workers Logs and sends nothing to a collector. Only a local one
 * sends spans, logs and metrics on, to the native trace journal's collector.
 */
export function isDeployed(env: {
  readonly DEPLOYMENT_PROTECTION?: string;
}): boolean {
  return Boolean(env.DEPLOYMENT_PROTECTION?.trim());
}

/** The local collector's address for one signal; none on a deployed Worker. */
export function localCollector(
  env: {
    readonly DEPLOYMENT_PROTECTION?: string;
    readonly OBSERVABILITY_ENABLED?: string;
  },
  url: string | undefined
): string | undefined {
  if (isDeployed(env) || env.OBSERVABILITY_ENABLED?.trim() === '0')
    return undefined;
  const trimmed = url?.trim();
  return trimmed === undefined || trimmed.length === 0 ? undefined : trimmed;
}

export type WorkerTelemetryRuntime = {
  readonly forceFlush: () => Promise<void>;
  readonly flushWith: (waitUntil: (promise: Promise<unknown>) => void) => void;
};
let workerTelemetry: WorkerTelemetryRuntime | null = null;

/**
 * A deployed Worker (the env file's protection is stamped on it) logs one
 * structured line per request and scheduled run, which Workers Logs keeps and
 * searches. Locally the trace journal already holds every span.
 */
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
  const logsUrl = localCollector(env, env.OBSERVABILITY_LOGS_URL);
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
  if (workerTelemetry !== null) return workerTelemetry;
  const collectorUrl = localCollector(env, env.OBSERVABILITY_COLLECTOR_URL);
  if (
    env.OBSERVABILITY_ENABLED?.trim() === '0' ||
    (collectorUrl === undefined && !isDeployed(env))
  ) {
    workerTelemetry = NO_TELEMETRY;
    return workerTelemetry;
  }
  const buildSha = env.BUILD_SHA?.trim() || 'development';
  const authorization = otlpAuthorization({
    user: env.OBSERVABILITY_COLLECTOR_USER,
    token: env.OBSERVABILITY_COLLECTOR_TOKEN?.trim(),
  });
  const logsUrl = localCollector(env, env.OBSERVABILITY_LOGS_URL);
  const metricsUrl = localCollector(env, env.OBSERVABILITY_METRICS_URL);
  const instanceId = createId();
  workerTelemetry = createWorkerTelemetry({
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
  return workerTelemetry;
}

export function telemetryEndpointOptions(env: ApiWorkerEnv) {
  return {
    observabilityCollectorUrl:
      localCollector(env, env.OBSERVABILITY_COLLECTOR_URL) ?? null,
    observabilityLogsUrl:
      localCollector(env, env.OBSERVABILITY_LOGS_URL) ?? null,
    observabilityMetricsUrl:
      localCollector(env, env.OBSERVABILITY_METRICS_URL) ?? null,
    observabilityEnvironment: deploymentTelemetryEnvironment(
      env.DEPLOYMENT_ENVIRONMENT
    ),
  };
}
