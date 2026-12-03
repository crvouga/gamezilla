import type { ContextManager } from '@opentelemetry/api';
import type { LogRecordExporter } from '@opentelemetry/sdk-logs';
import type { PushMetricExporter } from '@opentelemetry/sdk-metrics';
import type {
  IdGenerator,
  Sampler,
  SpanExporter,
  SpanProcessor,
} from '@opentelemetry/sdk-trace-base';
import type { Attributes } from '@pkgs/observability-root-shared-ts/attributes';
import type { TelemetryEnvironment } from '@pkgs/observability-root-shared-ts/deployment-environment';
import type { EventContract } from '@pkgs/observability-root-shared-ts/event-contract';
import type { ExperienceOsFamily } from '@pkgs/observability-root-shared-ts/experience-metrics';
import type { IdentitySource } from '@pkgs/observability-root-shared-ts/identity';
import type {
  MeasurementTimers,
  SyncCohort,
} from '@pkgs/observability-root-shared-ts/metric-contract';
import type { AttributeRedactor } from '@pkgs/observability-root-shared-ts/redaction';

export type TelemetryOptions = {
  readonly monotonicNow?: () => number;
  readonly performanceTimers?: MeasurementTimers;
  readonly syncCohort?: () => SyncCohort;
  readonly deviceOs?: ExperienceOsFamily;
  readonly serviceName: string;
  readonly serviceVersion: string;
  readonly environment: TelemetryEnvironment;
  readonly buildSha: string;
  readonly instanceId?: string;
  readonly exporter?: SpanExporter;
  readonly otlpUrl?: string;
  readonly otlpHeaders?: Record<string, string>;
  readonly identity?: IdentitySource;
  readonly redact?: AttributeRedactor;
  readonly resourceAttributes?: Attributes;
  readonly spanProcessors?: readonly SpanProcessor[];
  readonly sampler?: Sampler;
  readonly idGenerator?: IdGenerator;
  readonly contextManager?: ContextManager;
  readonly registerGlobal?: boolean;
  readonly logsUrl?: string;
  readonly metricsUrl?: string;
  readonly logExporter?: LogRecordExporter;
  readonly metricExporter?: PushMetricExporter;
  readonly eventContracts?: readonly EventContract[];
};

export type TelemetryRuntime = {
  readonly forceFlush: () => Promise<void>;
  readonly shutdown: () => Promise<void>;
};
