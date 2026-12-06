import {
  JsonLogsSerializer,
  JsonMetricsSerializer,
  JsonTraceSerializer,
} from '@opentelemetry/otlp-transformer';
import type { SpanExporter } from '@opentelemetry/sdk-trace-base';
import type { Timers } from '@pkgs/clock-shared-ts/types';
import type { HttpClient } from '@pkgs/http-client-shared-ts/types';
import { HttpOtlpExporter } from './http-otlp-exporter';
import type { TelemetryOptions } from './options';
import { TeeSpanExporter } from './tee-span-exporter';
import { type TrailRecord, TrailRecordExporter } from './trail-record-exporter';

export type WorkerTelemetryOptions = TelemetryOptions & {
  readonly http?: HttpClient;
  readonly timers?: Timers;
  readonly trailRecords?: (record: TrailRecord) => void;
};

function withTrailRecords(
  options: WorkerTelemetryOptions,
  exporter: SpanExporter | undefined
): SpanExporter | undefined {
  if (options.trailRecords === undefined) return exporter;
  const trail = new TrailRecordExporter(options.trailRecords);
  return exporter === undefined
    ? trail
    : new TeeSpanExporter([exporter, trail]);
}

type Transport = { readonly http: HttpClient; readonly timers: Timers };

export function workerExporterOptions(
  options: WorkerTelemetryOptions
): TelemetryOptions {
  if (!needsTransport(options)) {
    const exporter = requireTraceExporter(
      withTrailRecords(options, options.exporter)
    );
    return { ...options, exporter };
  }
  const transport = requireTransport(options);
  const exporter = requireTraceExporter(
    withTrailRecords(
      options,
      options.exporter ?? traceTransport(options, transport)
    )
  );
  return {
    ...options,
    exporter,
    ...logOverride(options, transport),
    ...metricOverride(options, transport),
  };
}

function needsTransport(options: WorkerTelemetryOptions): boolean {
  return (
    (options.exporter === undefined && options.otlpUrl !== undefined) ||
    (options.logsUrl !== undefined && options.logExporter === undefined) ||
    (options.metricsUrl !== undefined && options.metricExporter === undefined)
  );
}

function requireTransport(options: WorkerTelemetryOptions): Transport {
  const http = options.http;
  const timers = options.timers;
  if (http === undefined || timers === undefined)
    throw new Error('Worker telemetry requires injected HTTP and timers');
  return { http, timers };
}

function requireTraceExporter(
  exporter: SpanExporter | undefined
): SpanExporter {
  if (exporter === undefined)
    throw new Error('Worker telemetry requires an explicit trace endpoint');
  return exporter;
}

function traceTransport(
  options: WorkerTelemetryOptions,
  transport: Transport
): SpanExporter | undefined {
  if (options.otlpUrl === undefined) return undefined;
  return new HttpOtlpExporter(
    {
      url: options.otlpUrl,
      headers: options.otlpHeaders ?? {},
      serializer: JsonTraceSerializer,
      rejected: (response) =>
        Number(response.partialSuccess?.rejectedSpans ?? 0),
    },
    transport.http,
    transport.timers
  );
}

function logOverride(
  options: WorkerTelemetryOptions,
  transport: Transport
): Pick<TelemetryOptions, 'logExporter'> {
  if (options.logsUrl === undefined || options.logExporter !== undefined)
    return {};
  return {
    logExporter: new HttpOtlpExporter(
      {
        url: options.logsUrl,
        headers: options.otlpHeaders ?? {},
        serializer: JsonLogsSerializer,
        rejected: (response) =>
          Number(response.partialSuccess?.rejectedLogRecords ?? 0),
      },
      transport.http,
      transport.timers
    ),
  };
}

function metricOverride(
  options: WorkerTelemetryOptions,
  transport: Transport
): Pick<TelemetryOptions, 'metricExporter'> {
  if (options.metricsUrl === undefined || options.metricExporter !== undefined)
    return {};
  return {
    metricExporter: workerMetricExporter(
      options.metricsUrl,
      options.otlpHeaders ?? {},
      transport
    ),
  };
}

export function workerMetricExporter(
  url: string,
  headers: Readonly<Record<string, string>>,
  { http, timers }: Transport
) {
  return new HttpOtlpExporter(
    {
      url,
      headers,
      serializer: JsonMetricsSerializer,
      rejected: (response) =>
        Number(response.partialSuccess?.rejectedDataPoints ?? 0),
    },
    http,
    timers
  );
}
