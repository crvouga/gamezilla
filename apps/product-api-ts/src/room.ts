import { monotonicClock } from '@pkgs/clock-shared-ts/wall';

// @io-wall-ok random

import type { RoomNamespace } from '@libs/app-root-shared-ts/env';
import { createRoomServerDurableObject } from '@libs/room-app-server-ts/create-room-server-durable-object';
import type { RoomServerEnv } from '@libs/room-app-shared-ts/room-server-env';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { wallClock, wallTimers } from '@pkgs/clock-shared-ts/wall';
import { createGlobalHttpClient } from '@pkgs/http-client-shared-ts/global';
import type { WorkerTelemetry } from '@pkgs/observability-root-server-ts/worker-worker';
import { createWorkerTelemetry } from '@pkgs/observability-root-server-ts/worker-worker';
import { deploymentTelemetryEnvironment } from '@pkgs/observability-root-shared-ts/deployment-environment';
import { otlpAuthorization } from '@pkgs/observability-root-shared-ts/otlp-auth';
import { createOnceCell } from './once-cell';
import {
  collector,
  localMetricsCollector,
  ROOM_SERVICE_NAME,
} from './worker-telemetry';

type RoomWorkerEnv = {
  readonly ROOM?: RoomNamespace;
  readonly BUILD_SHA?: string;
  readonly OBSERVABILITY_COLLECTOR_TOKEN?: string;
  readonly OBSERVABILITY_COLLECTOR_URL?: string;
  readonly OBSERVABILITY_LOGS_URL?: string;
  readonly OBSERVABILITY_METRICS_URL?: string;
  readonly OBSERVABILITY_COLLECTOR_USER?: string;
  readonly OBSERVABILITY_ENABLED?: string;
  readonly DEPLOYMENT_ENVIRONMENT?: string;
  readonly DEPLOYMENT_PROTECTION?: string;
};

type RoomTelemetryRuntime = Pick<WorkerTelemetry, 'flushWith'>;

const roomTelemetryCell = createOnceCell<RoomTelemetryRuntime>();

function ensureWorkerTelemetry(env: RoomWorkerEnv): RoomTelemetryRuntime {
  return roomTelemetryCell.get(() => buildRoomTelemetry(env));
}

function buildRoomTelemetry(env: RoomWorkerEnv): RoomTelemetryRuntime {
  const collectorUrl = collector(env, env.OBSERVABILITY_COLLECTOR_URL);
  if (collectorUrl === undefined) return { flushWith: () => undefined };
  const buildSha = env.BUILD_SHA?.trim() || 'development';
  const authorization = otlpAuthorization({
    user: env.OBSERVABILITY_COLLECTOR_USER,
    token: env.OBSERVABILITY_COLLECTOR_TOKEN?.trim(),
  });
  const logsUrl = collector(env, env.OBSERVABILITY_LOGS_URL);
  const metricsUrl = localMetricsCollector(env, env.OBSERVABILITY_METRICS_URL);
  const instanceId = crypto.randomUUID();
  return createWorkerTelemetry({
    monotonicNow: monotonicClock.now,
    performanceTimers: wallTimers,
    syncCohort: () => 'server',
    http: createGlobalHttpClient(),
    timers: wallTimers,
    instanceId,
    serviceName: ROOM_SERVICE_NAME,
    serviceVersion: buildSha,
    environment: deploymentTelemetryEnvironment(env.DEPLOYMENT_ENVIRONMENT),
    buildSha,
    otlpUrl: collectorUrl,
    ...(logsUrl === undefined ? {} : { logsUrl }),
    ...(metricsUrl === undefined ? {} : { metricsUrl }),
    ...(authorization === undefined
      ? {}
      : { otlpHeaders: { Authorization: authorization } }),
  });
}

function unpredictableRandom(): number {
  const [high, low] = crypto.getRandomValues(new Uint32Array(2));
  return (
    ((present(high, 'high') >>> 5) * 67108864 + (present(low, 'low') >>> 6)) /
    9007199254740992
  );
}

const env: RoomServerEnv = {
  clock: wallClock,
  timers: wallTimers,
  createId: () => crypto.randomUUID(),
  random: unpredictableRandom,
  seed: 1n,
};

export const RoomServer = createRoomServerDurableObject(
  env,
  ensureWorkerTelemetry
);
