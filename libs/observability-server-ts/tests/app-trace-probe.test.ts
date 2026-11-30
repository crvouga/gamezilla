import { expect, test } from 'bun:test';
import {
  appTraceIsReadable,
  readDatabaseOpenMs,
  requestAppTrace,
  requestDatabaseTrace,
} from '@libs/observability-server-ts/app-trace-probe';
import { serviceName } from '@libs/product-identity-shared-ts/technical-names';
import type { HttpClient } from '@pkgs/http-client-shared-ts/types';
import { asks, trailEvent, workersLogs } from './workers-logs-fake';

const probe = {
  traceId: '11111111111111111111111111111111',
  spanId: '2222222222222222',
};
const NOW = 1_700_000_000_000;

function lookup(http: HttpClient) {
  return {
    probe,
    access: { http, accountId: 'account', token: 'read', service: 'worker' },
    nowMs: NOW,
    lookbackMs: 300_000,
  };
}

function recordOf(source: Readonly<Record<string, unknown>>) {
  return workersLogs((query) => ({
    events: asks(query, 'traceId', probe.traceId)
      ? [trailEvent(NOW - 1_000, { trail: 'worker.fetch', ...source })]
      : [],
  }));
}

// regression: observability-health-only-checks-empty-batches
test('a working query token or an empty trail cannot pass the app trail check', async () => {
  expect(await appTraceIsReadable(lookup(workersLogs(() => ({}))))).toBe(false);
});

test("the probe's own answered request is what makes the trail readable", async () => {
  const answered = recordOf({
    traceId: probe.traceId,
    service: serviceName('server'),
    statusCode: 200,
  });
  expect(await appTraceIsReadable(lookup(answered))).toBe(true);
  expect(answered.queries[0] && asks(answered.queries[0], 'trail')).toBe(true);
  const failed = recordOf({
    traceId: probe.traceId,
    service: serviceName('server'),
    statusCode: 500,
  });
  expect(await appTraceIsReadable(lookup(failed))).toBe(false);
});

test('the app request carries the investigation id', async () => {
  const seen = { traceparent: null as string | null };
  const http: HttpClient = {
    fetch: async (_input, init) => {
      seen.traceparent = new Headers(init?.headers).get('traceparent');
      return Response.json({ status: 'ok' });
    },
  };
  expect(await requestAppTrace(http, 'https://app.example', probe)).toBe(true);
  expect(seen.traceparent).toBe(`00-${probe.traceId}-${probe.spanId}-01`);
});

test('the database request carries the investigation id to a route that opens the database', async () => {
  const seen = { url: '', traceparent: null as string | null };
  const http: HttpClient = {
    fetch: async (input, init) => {
      seen.url = String(input);
      seen.traceparent = new Headers(init?.headers).get('traceparent');
      return Response.json(null);
    },
  };
  expect(await requestDatabaseTrace(http, 'https://app.example/', probe)).toBe(
    true
  );
  expect(seen.url).toBe('https://app.example/api/auth/session');
  expect(seen.traceparent).toBe(`00-${probe.traceId}-${probe.spanId}-01`);
  const failing: HttpClient = {
    fetch: async () => new Response('down', { status: 503 }),
  };
  expect(
    await requestDatabaseTrace(failing, 'https://app.example', probe)
  ).toBe(false);
});

// regression: workers-logs-nests-dotted-step-names
test("the time to reach the database is the connection step of the request's own record, as Workers Logs keeps it", async () => {
  const kept = recordOf({
    traceId: probe.traceId,
    steps: { db: { open: 40, query: 5 }, http: { server: { request: 90 } } },
  });
  expect(await readDatabaseOpenMs(lookup(kept))).toBe(40);
  const flat = recordOf({
    traceId: probe.traceId,
    steps: { 'db.open': 41, 'http.server.request': 90 },
  });
  expect(await readDatabaseOpenMs(lookup(flat))).toBe(41);
});

test('a record without the connection step, or no record, has no time to reach the database', async () => {
  const noConnection = recordOf({
    traceId: probe.traceId,
    steps: { http: { server: { request: 90 } } },
  });
  expect(await readDatabaseOpenMs(lookup(noConnection))).toBeNull();
  expect(await readDatabaseOpenMs(lookup(workersLogs(() => ({}))))).toBeNull();
});
