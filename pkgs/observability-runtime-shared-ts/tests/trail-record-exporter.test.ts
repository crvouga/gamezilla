import { expect, test } from 'bun:test';
import {
  type Context,
  ROOT_CONTEXT,
  type Span,
  trace,
} from '@opentelemetry/api';
import { resourceFromAttributes } from '@opentelemetry/resources';
import {
  BasicTracerProvider,
  InMemorySpanExporter,
  type ReadableSpan,
  SimpleSpanProcessor,
} from '@opentelemetry/sdk-trace-base';
import { present } from '@pkgs/assert-root-shared-ts/present';
import {
  type TrailRecord,
  trailRecords,
} from '@pkgs/observability-runtime-shared-ts/trail-record-exporter';
import { workerExporterOptions } from '@pkgs/observability-runtime-shared-ts/worker-exporters';

const REMOTE_TRACE = '0af7651916cd43dd8448eb211c80319c';

function recorded(
  record: (tracer: ReturnType<BasicTracerProvider['getTracer']>) => void
): ReadableSpan[] {
  const memory = new InMemorySpanExporter();
  const provider = new BasicTracerProvider({
    resource: resourceFromAttributes({
      'service.name': 'server',
      'service.version': 'abc123',
      'deployment.environment.name': 'prd',
    }),
    spanProcessors: [new SimpleSpanProcessor(memory)],
  });
  record(provider.getTracer('test'));
  return memory.getFinishedSpans();
}

function child(parent: Span): Context {
  return trace.setSpan(ROOT_CONTEXT, parent);
}

test('a request is one record that says what happened, to whom and how long its steps took', () => {
  const spans = recorded((tracer) => {
    const remote = trace.setSpanContext(ROOT_CONTEXT, {
      traceId: REMOTE_TRACE,
      spanId: 'b7ad6b7169203331',
      traceFlags: 1,
      isRemote: true,
    });
    const root = tracer.startSpan(
      'worker.fetch',
      { startTime: [0, 0] },
      remote
    );
    root.setAttribute('http.response.status_code', 200);
    const request = tracer.startSpan(
      'http.server.request',
      {
        startTime: [0, 1_000_000],
        attributes: { 'http.route': '/api/query', 'user.id': 'user-1' },
      },
      child(root)
    );
    const open = tracer.startSpan(
      'db.open',
      { startTime: [0, 2_000_000] },
      child(request)
    );
    open.end([0, 17_000_000]);
    const failed = tracer.startSpan(
      'db.query',
      { startTime: [0, 18_000_000] },
      child(request)
    );
    failed.setStatus({ code: 2 });
    failed.end([0, 19_000_000]);
    request.end([0, 20_000_000]);
    root.setStatus({ code: 1 });
    root.end([0, 21_000_000]);
  });
  const [record, ...rest] = trailRecords(spans);
  expect(rest).toEqual([]);
  expect(record).toEqual({
    trail: 'worker.fetch',
    traceId: REMOTE_TRACE,
    spanId: expect.any(String),
    environment: 'prd',
    service: 'server',
    version: 'abc123',
    status: 'ok',
    durationMs: 21,
    statusCode: 200,
    route: '/api/query',
    userId: 'user-1',
    spans: 4,
    errors: 1,
    steps: { 'db.open': 15, 'db.query': 1, 'http.server.request': 19 },
  });
});

test('every piece of work that began in an export is its own record', () => {
  const spans = recorded((tracer) => {
    const drain = tracer.startSpan('outbox.drain', { startTime: [0, 0] });
    drain.setStatus({ code: 2 });
    drain.end([1, 0]);
    tracer.startSpan('worker.fetch', { startTime: [0, 0] }).end([0, 5_000_000]);
  });
  expect(
    trailRecords(spans).map((record) => [
      record.trail,
      record.status,
      record.durationMs,
      record.spans,
    ])
  ).toEqual([
    ['outbox.drain', 'error', 1000, 1],
    ['worker.fetch', 'unset', 5, 1],
  ]);
});

test('a span whose parent ran here is a step, never a record of its own', () => {
  const spans = recorded((tracer) => {
    const root = tracer.startSpan('worker.fetch', { startTime: [0, 0] });
    tracer
      .startSpan('db.open', { startTime: [0, 0] }, child(root))
      .end([0, 1_000_000]);
  });
  expect(trailRecords(spans.filter((span) => span.name === 'db.open'))).toEqual(
    []
  );
});

test('a Worker writes one line per record beside its other exporter', async () => {
  const records: TrailRecord[] = [];
  const memory = new InMemorySpanExporter();
  const configured = workerExporterOptions({
    serviceName: 'server',
    serviceVersion: '1',
    buildSha: '1',
    environment: 'prd',
    exporter: memory,
    trailRecords: (record) => records.push(record),
  });
  const spans = recorded((tracer) => {
    tracer.startSpan('worker.fetch', { startTime: [0, 0] }).end([0, 0]);
  });
  const outcome = await new Promise<{ code: number }>((resolve) =>
    present(configured.exporter, 'configured.exporter').export(spans, resolve)
  );
  expect(outcome.code).toBe(0);
  expect(memory.getFinishedSpans()).toHaveLength(1);
  expect(records.map((record) => record.trail)).toEqual(['worker.fetch']);
});

test('trail records alone are enough to export a Worker’s spans', () => {
  const configured = workerExporterOptions({
    serviceName: 'server',
    serviceVersion: '1',
    buildSha: '1',
    environment: 'prd',
    trailRecords: () => undefined,
  });
  expect(configured.exporter).toBeDefined();
});
