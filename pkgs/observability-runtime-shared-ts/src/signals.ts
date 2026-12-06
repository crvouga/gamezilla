import { metrics } from '@opentelemetry/api';
import { logs } from '@opentelemetry/api-logs';
import { OTLPLogExporter } from '@opentelemetry/exporter-logs-otlp-http';
import { OTLPMetricExporter } from '@opentelemetry/exporter-metrics-otlp-http';
import { resourceFromAttributes } from '@opentelemetry/resources';
import {
  BatchLogRecordProcessor,
  LoggerProvider,
  type LogRecordExporter,
} from '@opentelemetry/sdk-logs';
import {
  AggregationType,
  createAllowListAttributesProcessor,
  InstrumentType,
  MeterProvider,
  PeriodicExportingMetricReader,
} from '@opentelemetry/sdk-metrics';
import type { Timers } from '@pkgs/clock-shared-ts/types';
import type { HttpClient } from '@pkgs/http-client-shared-ts/types';
import { ATTR } from '@pkgs/observability-root-shared-ts/attributes';
import {
  createExperienceRecorder,
  installExperience,
} from '@pkgs/observability-root-shared-ts/experience-metrics';
import { installStructuredLogBridge } from '@pkgs/observability-root-shared-ts/log';
import {
  HISTOGRAM_BOUNDARIES,
  installSyncPerformance,
  METRIC_DIMENSION_KEYS,
  SERIES_BUDGET,
  setMetricEnvironment,
} from '@pkgs/observability-root-shared-ts/metric-contract';
import { FlushLogProcessor } from './flush-log-processor';
import { FlushMetricReader } from './flush-metric-reader';
import { GuardedLogExporter } from './guarded-log-exporter';
import type { TelemetryOptions, TelemetryRuntime } from './options';
import { workerMetricExporter } from './worker-exporters';

export function createSignals(
  options: TelemetryOptions,
  worker: boolean
): TelemetryRuntime {
  const resource = createResource(options);
  const meter = createMeter(options, resource, worker);
  const logger = createLoggerProvider(options, resource, meter, worker);
  if (options.registerGlobal !== false) registerGlobals(options, meter, logger);
  const measured =
    meter !== undefined && options.registerGlobal !== false
      ? options.monotonicNow
      : undefined;
  const releasePerformance = startPerformance(options, measured);
  const releaseExperience = startExperience(options, measured);
  return {
    async forceFlush() {
      await flushProviders(logger, meter);
    },
    async shutdown() {
      releasePerformance?.();
      releaseExperience?.();
      await Promise.all([logger?.shutdown(), meter?.shutdown()]);
    },
  };
}

function createResource(options: TelemetryOptions) {
  return resourceFromAttributes({
    ...(options.instanceId === undefined
      ? {}
      : { [ATTR.SERVICE_INSTANCE_ID]: options.instanceId }),
    [ATTR.SERVICE_NAME]: options.serviceName,
    [ATTR.SERVICE_VERSION]: options.serviceVersion,
    [ATTR.DEPLOYMENT_ENVIRONMENT_NAME]: options.environment,
    [ATTR.APP_BUILD_SHA]: options.buildSha,
  });
}

function registerGlobals(
  options: TelemetryOptions,
  meter: MeterProvider | undefined,
  logger: LoggerProvider | undefined
): void {
  if (meter !== undefined) {
    metrics.setGlobalMeterProvider(meter);
    setMetricEnvironment(options.environment);
  }
  if (logger !== undefined) {
    logs.setGlobalLoggerProvider(logger);
    installStructuredLogBridge();
  }
}

function startPerformance(
  options: TelemetryOptions,
  measured: TelemetryOptions['monotonicNow']
) {
  if (measured === undefined) return undefined;
  return installSyncPerformance(measured, {
    ...(options.performanceTimers === undefined
      ? {}
      : { timers: options.performanceTimers }),
    ...(options.syncCohort === undefined ? {} : { cohort: options.syncCohort }),
  });
}

function startExperience(
  options: TelemetryOptions,
  measured: TelemetryOptions['monotonicNow']
) {
  if (measured === undefined || options.deviceOs === undefined)
    return undefined;
  return installExperience(
    createExperienceRecorder({
      os: options.deviceOs,
      now: measured,
      ...(options.performanceTimers === undefined
        ? {}
        : { timers: options.performanceTimers }),
    })
  );
}

async function flushProviders(
  logger: LoggerProvider | undefined,
  meter: MeterProvider | undefined
): Promise<void> {
  try {
    await logger?.forceFlush();
  } finally {
    await meter?.forceFlush();
  }
}

function createMeter(
  options: TelemetryOptions,
  resource: ReturnType<typeof resourceFromAttributes>,
  worker: boolean
) {
  const metricExporter =
    options.metricExporter ??
    (options.metricsUrl === undefined
      ? undefined
      : new OTLPMetricExporter({
          url: options.metricsUrl,
          ...(options.otlpHeaders === undefined
            ? {}
            : { headers: options.otlpHeaders }),
        }));
  return metricExporter === undefined
    ? undefined
    : new MeterProvider({
        resource,
        readers: [
          worker
            ? new FlushMetricReader(metricExporter)
            : new PeriodicExportingMetricReader({ exporter: metricExporter }),
        ],
        views: Object.values(InstrumentType).map((instrumentType) => ({
          instrumentType,
          aggregationCardinalityLimit: SERIES_BUDGET,
          attributesProcessors: [
            createAllowListAttributesProcessor([...METRIC_DIMENSION_KEYS]),
          ],
          ...(instrumentType === InstrumentType.HISTOGRAM
            ? {
                aggregation: {
                  type: AggregationType.EXPLICIT_BUCKET_HISTOGRAM,
                  options: {
                    boundaries: [...HISTOGRAM_BOUNDARIES],
                  },
                },
              }
            : {}),
        })),
      });
}

function createLoggerProvider(
  options: TelemetryOptions,
  resource: ReturnType<typeof resourceFromAttributes>,
  meter: MeterProvider | undefined,
  worker: boolean
) {
  const logExporter =
    options.logExporter ??
    (options.logsUrl === undefined
      ? undefined
      : new OTLPLogExporter({
          url: options.logsUrl,
          ...(options.otlpHeaders === undefined
            ? {}
            : { headers: options.otlpHeaders }),
        }));
  return logExporter === undefined
    ? undefined
    : new LoggerProvider({
        resource,
        processors: [logProcessor(options, meter, logExporter, worker)],
        logRecordLimits: {
          attributeCountLimit: 32,
          attributeValueLengthLimit: 512,
        },
      });
}

function logProcessor(
  options: TelemetryOptions,
  meter: MeterProvider | undefined,
  exporter: LogRecordExporter,
  worker: boolean
) {
  const guarded = new GuardedLogExporter(
    exporter,
    options.eventContracts ?? [],
    meter?.getMeter('@pkgs/observability')
  );
  return worker
    ? new FlushLogProcessor(guarded)
    : new BatchLogRecordProcessor({
        exporter: guarded,
        maxQueueSize: 2048,
        maxExportBatchSize: 256,
        exportTimeoutMillis: 5000,
      });
}

export function createWorkerMetrics(options: {
  readonly url: string;
  readonly headers: Readonly<Record<string, string>>;
  readonly http: HttpClient;
  readonly timers: Timers;
  readonly serviceName: string;
  readonly instanceId: string;
  readonly environment: string;
}) {
  const provider = new MeterProvider({
    resource: resourceFromAttributes({
      [ATTR.SERVICE_NAME]: options.serviceName,
      [ATTR.SERVICE_INSTANCE_ID]: options.instanceId,
      [ATTR.DEPLOYMENT_ENVIRONMENT_NAME]: options.environment,
    }),
    readers: [
      new FlushMetricReader(
        workerMetricExporter(options.url, options.headers, options)
      ),
    ],
  });
  return {
    meter: provider.getMeter('@pkgs/observability'),
    forceFlush: () => provider.forceFlush(),
  };
}
