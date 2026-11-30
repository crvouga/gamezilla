// @io-wall-ok — tools composition root owns the local collector's listener.

import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { plannedPort, reservePort } from './free-port';

const MAX_OTLP_BODY_BYTES = 5 * 1024 * 1024;

export type ObservabilityStack = {
  /** Exact OTLP/HTTP trace endpoint consumed by every application runtime. */
  readonly collectorUrl: string;
  /** Exact OTLP/HTTP logs endpoint. Same collector, logs signal. */
  readonly logsUrl: string;
  /** Exact OTLP/HTTP metrics endpoint. Same collector, metrics signal. */
  readonly metricsUrl: string;
  /** Native NDJSON source consumed directly by `bun obs`. */
  readonly traceDir: string;
  stop(): Promise<void>;
};

/** The native collector's one listener. */
export type ObservabilityPorts = {
  readonly collector: number;
};

function portFor(planned: number | undefined) {
  return planned === undefined ? reservePort() : plannedPort(planned);
}

const SIGNAL_FILES = {
  '/v1/traces': { file: 'spans.ndjson', field: 'resourceSpans' },
  '/v1/logs': { file: 'logs.ndjson', field: 'resourceLogs' },
  '/v1/metrics': { file: 'metrics.ndjson', field: 'resourceMetrics' },
} as const;

function signalUrls(origin: string): {
  readonly collectorUrl: string;
  readonly logsUrl: string;
  readonly metricsUrl: string;
} {
  return {
    collectorUrl: `${origin}/v1/traces`,
    logsUrl: `${origin}/v1/logs`,
    metricsUrl: `${origin}/v1/metrics`,
  };
}

function corsHeaders(): HeadersInit {
  return {
    'access-control-allow-headers': 'content-type,traceparent,tracestate',
    'access-control-allow-methods': 'POST,OPTIONS',
    'access-control-allow-origin': '*',
  };
}

function signalFor(pathname: string): {
  readonly file: string;
  readonly field: string;
} | null {
  if (!Object.hasOwn(SIGNAL_FILES, pathname)) return null;
  return SIGNAL_FILES[pathname as keyof typeof SIGNAL_FILES];
}

function isSignalDocument(
  value: unknown,
  field: string
): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object') return false;
  return Array.isArray((value as Record<string, unknown>)[field]);
}

/** Fast, dependency-free OTLP/HTTP JSON receiver for normal local development. */
async function startNativeCollector(
  dataDir: string,
  ports: ObservabilityPorts | undefined,
  instanceId: string
): Promise<ObservabilityStack> {
  mkdirSync(dataDir, { recursive: true });
  writeFileSync(
    join(dataDir, 'trace-source.json'),
    JSON.stringify({
      instanceId,
      startedAtMs: Date.now(),
      observabilityTraceDir: dataDir,
    })
  );
  const reservation = portFor(ports?.collector);
  await reservation.release();
  const server = Bun.serve({
    hostname: '127.0.0.1',
    port: reservation.port,
    maxRequestBodySize: MAX_OTLP_BODY_BYTES,
    async fetch(request) {
      const url = new URL(request.url);
      if (request.method === 'OPTIONS') {
        return new Response(null, { status: 204, headers: corsHeaders() });
      }
      const signal = signalFor(url.pathname);
      if (request.method !== 'POST' || signal === null) {
        return new Response('not found', { status: 404 });
      }
      const contentType = request.headers.get('content-type') ?? '';
      if (!contentType.toLowerCase().startsWith('application/json')) {
        return new Response('OTLP/HTTP JSON required', { status: 415 });
      }
      const text = await request.text();
      let document: unknown;
      try {
        document = JSON.parse(text);
      } catch {
        return new Response('invalid OTLP JSON', { status: 400 });
      }
      if (!isSignalDocument(document, signal.field)) {
        return new Response(`${signal.field} required`, { status: 400 });
      }
      appendFileSync(
        join(dataDir, signal.file),
        `${JSON.stringify(document)}\n`,
        'utf8'
      );
      return new Response(null, { status: 200, headers: corsHeaders() });
    },
  });
  return {
    ...signalUrls(server.url.origin),
    traceDir: dataDir,
    async stop() {
      await server.stop(true);
    },
  };
}

export async function startObservabilityStack(args: {
  readonly instanceId: string;
  readonly dataDir: string;
  /** Planned ports; without them the listener asks the OS for its own. */
  readonly ports?: ObservabilityPorts | undefined;
}): Promise<ObservabilityStack> {
  return startNativeCollector(args.dataDir, args.ports, args.instanceId);
}
