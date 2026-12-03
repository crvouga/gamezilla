import type { ReadableSpan, SpanExporter } from '@opentelemetry/sdk-trace-base';
import { ATTR } from '@pkgs/observability-root-shared-ts/attributes';

export type TrailRecord = {
  readonly trail: string;
  readonly traceId: string;
  readonly spanId: string;
  readonly environment?: string;
  readonly service?: string;
  readonly version?: string;
  readonly status: 'ok' | 'error' | 'unset';
  readonly durationMs: number;
  readonly statusCode?: number;
  readonly route?: string;
  readonly userId?: string;
  readonly spans: number;
  readonly errors: number;
  readonly steps: Readonly<Record<string, number>>;
};

const MAX_STEPS = 32;

function milliseconds(time: readonly [number, number]): number {
  return time[0] * 1_000 + time[1] / 1_000_000;
}

function statusOf(span: ReadableSpan): TrailRecord['status'] {
  return span.status.code === 2
    ? 'error'
    : span.status.code === 1
      ? 'ok'
      : 'unset';
}

function isLocalRoot(span: ReadableSpan): boolean {
  return (
    span.parentSpanContext === undefined ||
    span.parentSpanContext.isRemote === true
  );
}

function firstString(
  spans: readonly ReadableSpan[],
  key: string
): string | undefined {
  for (const span of spans) {
    const value = span.attributes[key] ?? span.resource.attributes[key];
    if (typeof value === 'string' && value.length > 0) return value;
  }
  return undefined;
}

function firstNumber(
  spans: readonly ReadableSpan[],
  key: string
): number | undefined {
  for (const span of spans) {
    const value = span.attributes[key];
    if (typeof value === 'number') return value;
  }
  return undefined;
}

function stepsOf(
  root: ReadableSpan,
  spans: readonly ReadableSpan[]
): Record<string, number> {
  const steps: Record<string, number> = {};
  for (const span of spans) {
    if (span === root || span.name in steps) continue;
    if (Object.keys(steps).length >= MAX_STEPS) break;
    steps[span.name] = milliseconds(span.duration);
  }
  return steps;
}

export function trailRecords(
  spans: readonly ReadableSpan[]
): readonly TrailRecord[] {
  const byTrace = new Map<string, ReadableSpan[]>();
  for (const span of spans) {
    const traceId = span.spanContext().traceId;
    const group = byTrace.get(traceId);
    if (group === undefined) byTrace.set(traceId, [span]);
    else group.push(span);
  }
  return spans.filter(isLocalRoot).map((root) => {
    const context = root.spanContext();
    const trace = byTrace.get(context.traceId) ?? [root];
    const ordered = [root, ...trace.filter((span) => span !== root)];
    const environment = firstString(ordered, ATTR.DEPLOYMENT_ENVIRONMENT_NAME);
    const service = firstString(ordered, ATTR.SERVICE_NAME);
    const version = firstString(ordered, ATTR.SERVICE_VERSION);
    const statusCode = firstNumber(ordered, ATTR.HTTP_RESPONSE_STATUS_CODE);
    const route = firstString(ordered, ATTR.HTTP_ROUTE);
    const userId = firstString(ordered, ATTR.USER_ID);
    return {
      trail: root.name,
      traceId: context.traceId,
      spanId: context.spanId,
      ...(environment === undefined ? {} : { environment }),
      ...(service === undefined ? {} : { service }),
      ...(version === undefined ? {} : { version }),
      status: statusOf(root),
      durationMs: milliseconds(root.duration),
      ...(statusCode === undefined ? {} : { statusCode }),
      ...(route === undefined ? {} : { route }),
      ...(userId === undefined ? {} : { userId }),
      spans: trace.length,
      errors: trace.filter((span) => span.status.code === 2).length,
      steps: stepsOf(root, trace),
    };
  });
}

export class TrailRecordExporter implements SpanExporter {
  constructor(private readonly write: (record: TrailRecord) => void) {}

  export(
    spans: ReadableSpan[],
    resultCallback: (result: { code: 0 | 1; error?: Error }) => void
  ): void {
    try {
      for (const record of trailRecords(spans)) this.write(record);
      resultCallback({ code: 0 });
    } catch (cause) {
      resultCallback({
        code: 1,
        error: cause instanceof Error ? cause : new Error(String(cause)),
      });
    }
  }

  async forceFlush(): Promise<void> {}

  async shutdown(): Promise<void> {}
}
