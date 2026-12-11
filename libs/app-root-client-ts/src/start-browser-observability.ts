import {
  installBrowserObservabilityBoundaries,
  setBrowserTraceFlush,
} from '@libs/app-env-client-ts/browser-boundaries';
import { browserObservabilityIdentity } from '@libs/app-env-client-ts/browser-identity';
import { APP_VERSION } from '@libs/app-root-shared-ts/app-metadata';
import { serviceName } from '@libs/product-identity-shared-ts/technical-names';
import { LAYOUT_STABILITY_GLOBAL } from '@pkgs/layout-stability-shared-ts/layout-stability';
import { installLayoutStabilityMonitor } from '@pkgs/layout-stability-shared-ts/layout-stability-monitor';
import { createBrowserTelemetry } from '@pkgs/observability-root-client-ts/browser';
import {
  browserPaintSchedulers,
  installDeviceExperience,
  noteLayoutShift,
  personDeviceOs,
} from '@pkgs/observability-root-client-ts/experience-device';
import { createHttpSpanExporter } from '@pkgs/observability-root-client-ts/http-span-exporter';
import { reportLayoutStability } from '@pkgs/observability-root-client-ts/layout-stability-telemetry';
import { installMainThreadStallWatch } from '@pkgs/observability-root-client-ts/main-thread-stall';
import { UNSTATED_ENVIRONMENT } from '@pkgs/observability-root-shared-ts/deployment-environment';
import type { ExperienceOsFamily } from '@pkgs/observability-root-shared-ts/experience-metrics';
import { AcknowledgedLogExporter } from '@pkgs/observability-runtime-shared-ts/acknowledged-log-exporter';
import { acknowledgedMetricExporter } from '@pkgs/observability-runtime-shared-ts/acknowledged-metric-exporter';
import { TelemetryOutbox } from '@pkgs/observability-runtime-shared-ts/telemetry-outbox';
import type { BrowserObservabilityArgs } from './browser-observability-args';
import { createOfflineHttp } from './offline-network-http';
import { installBrowserPerformanceTelemetry } from './wall';

const startedOn = new WeakSet<Window>();

export function startBrowserObservability(
  args: BrowserObservabilityArgs,
  buildSha: string
): void {
  if (startedOn.has(window)) return;
  startedOn.add(window);
  const outbox = new TelemetryOutbox({
    store: args.env.objectStore.withPrefix('observability/outbox/'),
    http: { fetch: createOfflineHttp(args.offline, args.env.server) },
    clock: args.env.clock,
    timers: args.env.timers,
    createId: args.env.createId,
    endpoints: {
      traces: signalUrl(args.env.serverUrl, 'traces'),
      logs: signalUrl(args.env.serverUrl, 'logs'),
    },
  });
  const deviceOs = personDeviceOs(window);
  const runtime = openTelemetry(args, buildSha, outbox, deviceOs);
  outbox.start();
  if (deviceOs !== undefined)
    installDeviceExperience({
      window,
      now: args.monotonicNow,
      timers: args.env.timers,
      paint: browserPaintSchedulers(window),
    });
  const removePerformance = installBrowserPerformanceTelemetry(
    args.env.clock.now,
    noteLayoutShift
  );
  reportLayoutStability({
    monitor: installLayoutStabilityMonitor(window, LAYOUT_STABILITY_GLOBAL),
    now: args.env.clock.now,
    createId: args.env.createId,
  });
  setBrowserTraceFlush(() => runtime.forceFlush());
  const removeBoundaries = installBrowserObservabilityBoundaries({
    timeOriginMs: args.timeOriginMs,
  });
  const removeStallWatch = installMainThreadStallWatch({
    now: args.env.clock.now,
    timers: args.env.timers,
    document,
  });
  window.addEventListener('pagehide', () => {
    removePerformance();
    removeBoundaries();
    removeStallWatch();
    void runtime.forceFlush().catch(() => undefined);
  });
}

function openTelemetry(
  args: BrowserObservabilityArgs,
  buildSha: string,
  outbox: TelemetryOutbox,
  deviceOs: ExperienceOsFamily | undefined
) {
  const http = outbox.http;
  const tracesUrl = signalUrl(args.env.serverUrl, 'traces');
  return createBrowserTelemetry({
    instanceId: args.env.createId(),
    monotonicNow: args.monotonicNow,
    performanceTimers: args.env.timers,
    ...(deviceOs === undefined ? {} : { deviceOs }),
    syncCohort: () =>
      document.visibilityState === 'visible' ? 'foreground' : 'background',
    metricExporter: acknowledgedMetricExporter(
      signalUrl(args.env.serverUrl, 'metrics'),
      { fetch: createOfflineHttp(args.offline, args.env.server) },
      args.env.timers
    ),
    serviceName: serviceName('client'),
    serviceVersion: APP_VERSION,
    environment: UNSTATED_ENVIRONMENT,
    buildSha,
    identity: browserObservabilityIdentity,
    document,
    exporter: createHttpSpanExporter({ url: tracesUrl, http }),
    otlpUrl: tracesUrl,
    logExporter: new AcknowledgedLogExporter(
      signalUrl(args.env.serverUrl, 'logs'),
      {},
      http,
      args.env.timers
    ),
  });
}

function signalUrl(
  serverUrl: string,
  signal: 'traces' | 'logs' | 'metrics'
): string {
  return new URL(`/api/observability/v1/${signal}`, serverUrl).toString();
}
