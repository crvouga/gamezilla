import { serviceName } from '@libs/product-identity-shared-ts/technical-names';
import type { HttpClient } from '@pkgs/http-client-shared-ts/types';
import { ATTR } from '@pkgs/observability-root-shared-ts/attributes';
import { TempoTraceStore } from '@pkgs/observability-root-shared-ts/tempo';

export type AppTraceProbe = {
  readonly traceId: string;
  readonly spanId: string;
};

export async function requestAppTrace(
  http: HttpClient,
  apiOrigin: string,
  probe: AppTraceProbe
): Promise<boolean> {
  const response = await http.fetch(
    `${apiOrigin.replace(/\/$/, '')}/api/health`,
    {
      headers: { traceparent: `00-${probe.traceId}-${probe.spanId}-01` },
    }
  );
  return response.ok;
}

export async function requestDatabaseTrace(
  http: HttpClient,
  apiOrigin: string,
  probe: AppTraceProbe
): Promise<boolean> {
  const response = await http.fetch(
    `${apiOrigin.replace(/\/$/, '')}/api/auth/session`,
    { headers: { traceparent: `00-${probe.traceId}-${probe.spanId}-01` } }
  );
  await response.body?.cancel();
  return response.status < 500;
}

export type AppTraceCredentials = {
  readonly probe: AppTraceProbe;
  readonly tempoUrl: string;
  readonly tempoUser: string;
  readonly tempoToken: string;
  readonly nowMs: number;
};

export async function readDatabaseOpenMs(
  http: HttpClient,
  args: AppTraceCredentials
): Promise<number | null> {
  const store = new TempoTraceStore({
    baseUrl: args.tempoUrl.replace(/\/$/, ''),
    fetch: (input, init) => http.fetch(input, init),
    now: () => args.nowMs,
    username: args.tempoUser,
    token: args.tempoToken,
  });
  const trace = await store.getTrace(args.probe.traceId);
  if (trace === null || trace === undefined) return null;
  const spans = trace.spans.filter(
    (span) => span.traceId === args.probe.traceId
  );
  if (!spans.some((span) => span.name === 'worker.fetch')) return null;
  const open = spans.find((span) => span.name === 'db.open');
  return open === undefined ? null : open.durationMs;
}

export async function appTraceIsReadable(
  http: HttpClient,
  args: {
    readonly probe: AppTraceProbe;
    readonly tempoUrl: string;
    readonly tempoUser: string;
    readonly tempoToken: string;
    readonly nowMs: number;
  }
): Promise<boolean> {
  const store = new TempoTraceStore({
    baseUrl: args.tempoUrl.replace(/\/$/, ''),
    fetch: (input, init) => http.fetch(input, init),
    now: () => args.nowMs,
    username: args.tempoUser,
    token: args.tempoToken,
  });
  const trace = await store.getTrace(args.probe.traceId);
  return (
    trace?.spans.some(
      (span) =>
        span.traceId === args.probe.traceId &&
        span.name === 'worker.fetch' &&
        span.attributes[ATTR.SERVICE_NAME] === serviceName('server') &&
        span.attributes[ATTR.HTTP_RESPONSE_STATUS_CODE] === 200
    ) ?? false
  );
}

export async function readEnvironmentSpanSources(
  http: HttpClient,
  args: Omit<AppTraceCredentials, 'probe'> & {
    readonly traceId: string;
    readonly environment: string;
  }
) {
  const store = new TempoTraceStore({
    baseUrl: args.tempoUrl.replace(/\/$/, ''),
    fetch: (input, init) => http.fetch(input, init),
    now: () => args.nowMs,
    username: args.tempoUser,
    token: args.tempoToken,
    environment: args.environment,
  });
  const document = await store.getTrace(args.traceId);
  return (document?.spans ?? []).slice(0, 3).map((span) => ({
    traceId: span.traceId,
    service: span.attributes[ATTR.SERVICE_NAME],
    operation: span.name,
    version: span.attributes[ATTR.SERVICE_VERSION],
    instance: span.attributes[ATTR.SERVICE_INSTANCE_ID],
  }));
}
