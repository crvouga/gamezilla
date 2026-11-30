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
  /**
   * Where one record per request or scheduled run goes: the Worker's
   * structured log, which its log store keeps and searches.
   */
  readonly trailRecords?: (record: TrailRecord) => void;
};

/** The trail records beside whatever else exports the spans. */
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

/** Only explicitly injected exporters or transports can perform Worker I/O. */
export function workerExporterOptions(
  options: WorkerTelemetryOptions
): TelemetryOptions {
  const needsTransport =
    (options.exporter === undefined && options.otlpUrl !== undefined) ||
    (options.logsUrl !== undefined && options.logExporter === undefined) ||
    (options.metricsUrl !== undefined && options.metricExporter === undefined);
  if (!needsTransport) {
    const exporter = withTrailRecords(options, options.exporter);
    if (exporter === undefined)
      throw new Error('Worker telemetry requires an explicit trace endpoint');
    return { ...options, exporter };
  }
  const http = options.http;
  const timers = options.timers;
  if (http === undefined || timers === undefined)
    throw new Error('Worker telemetry requires injected HTTP and timers');
  const headers = options.otlpHeaders ?? {};
  const otlpUrl = options.otlpUrl;
  const exporter = withTrailRecords(
    options,
    options.exporter ??
      (otlpUrl === undefined
        ? undefined
        : new HttpOtlpExporter(
            {
              url: otlpUrl,
              headers,
              serializer: JsonTraceSerializer,
              rejected: (response) =>
                Number(response.partialSuccess?.rejectedSpans ?? 0),
            },
            http,
            timers
          ))
  );
  if (exporter === undefined)
    throw new Error('Worker telemetry requires an explicit trace endpoint');
  return {
    ...options,
    exporter,
    ...(options.logsUrl === undefined || options.logExporter !== undefined
      ? {}
      : {
          logExporter: new HttpOtlpExporter(
            {
              url: options.logsUrl,
              headers,
              serializer: JsonLogsSerializer,
              rejected: (response) =>
                Number(response.partialSuccess?.rejectedLogRecords ?? 0),
            },
            http,
            timers
          ),
        }),
    ...(options.metricsUrl === undefined || options.metricExporter !== undefined
      ? {}
      : {
          metricExporter: new HttpOtlpExporter(
            {
              url: options.metricsUrl,
              headers,
              serializer: JsonMetricsSerializer,
              rejected: (response) =>
                Number(response.partialSuccess?.rejectedDataPoints ?? 0),
            },
            http,
            timers
          ),
        }),
  };
}
