import { ATTR } from './attributes';
import { diagnosticAttributes } from './diagnostic-log';

type ProcessFailureArgs = {
  readonly serviceName: string;
  readonly instanceId: string;
  readonly error: Error;
  readonly nowMs: number;
  readonly createId: () => string;
  readonly pid?: number;
  readonly exitCode?: number;
  readonly signal?: string;
};

export function processFailureDocument(args: ProcessFailureArgs) {
  const time = String(Math.trunc(args.nowMs * 1_000_000));
  const attributes = diagnosticAttributes({
    severity: 'error',
    message: 'process failed',
    loggerName: args.serviceName,
    context: {
      error: args.error,
      [ATTR.PROCESS_PID]: args.pid,
      [ATTR.PROCESS_EXIT_CODE]: args.exitCode,
      [ATTR.PROCESS_EXIT_SIGNAL]: args.signal,
    },
  });
  const entries = otlpEntries(attributes);
  const traceId = args.createId().replaceAll('-', '');
  const spanId = args.createId().replaceAll('-', '').slice(0, 16);
  return {
    resourceSpans: [
      {
        resource: processResource(args),
        scopeSpans: [
          {
            scope: { name: '@pkgs/observability' },
            spans: [
              failureSpan({
                traceId,
                spanId,
                time,
                entries,
                message: attributes[ATTR.EXCEPTION_MESSAGE],
              }),
            ],
          },
        ],
      },
    ],
  };
}

function processResource(args: ProcessFailureArgs) {
  return {
    attributes: [
      { key: ATTR.SERVICE_NAME, value: { stringValue: args.serviceName } },
      {
        key: ATTR.SERVICE_INSTANCE_ID,
        value: { stringValue: args.instanceId },
      },
      {
        key: ATTR.DEPLOYMENT_ENVIRONMENT_NAME,
        value: { stringValue: 'local' },
      },
    ],
  };
}

function otlpEntries(attributes: ReturnType<typeof diagnosticAttributes>) {
  return Object.entries(attributes).map(([key, value]) => ({
    key,
    value: otlpValue(value),
  }));
}

function otlpValue(value: unknown) {
  if (typeof value === 'number') return { doubleValue: value };
  if (typeof value === 'boolean') return { boolValue: value };
  return { stringValue: String(value) };
}

function failureSpan(input: {
  readonly traceId: string;
  readonly spanId: string;
  readonly time: string;
  readonly message: unknown;
  readonly entries: ReturnType<typeof otlpEntries>;
}) {
  return {
    traceId: input.traceId,
    spanId: input.spanId,
    name: 'process.failure',
    startTimeUnixNano: input.time,
    endTimeUnixNano: input.time,
    status: {
      code: 2,
      message: input.message,
    },
    attributes: input.entries,
    events: [
      {
        name: 'exception',
        timeUnixNano: input.time,
        attributes: input.entries.filter((entry) =>
          entry.key.startsWith('exception.')
        ),
      },
    ],
  };
}
