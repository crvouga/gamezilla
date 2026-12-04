import { expect, test } from 'bun:test';
import {
  type BrowserTelemetryEnv,
  mountBrowserTelemetryIngress,
} from '@libs/app-root-server-ts/browser-telemetry-ingress';
import { resolveWebClientOrigin } from '@libs/app-root-shared-ts/web-client-origin';
import type { ApiHonoEnv } from '@libs/auth-shared-ts/api-hono-env';
import type { AuthContext } from '@libs/auth-shared-ts/types';
import { brandOrigin } from '@libs/product-identity-shared-ts/brand-hosts';
import { serviceName } from '@libs/product-identity-shared-ts/technical-names';
import { HttpResponseScope } from '@pkgs/http-client-shared-ts/response-scope';
import { Hono } from 'hono';

type TelemetryCall = {
  url: string;
  authorization: string | null;
  payload: unknown;
};

const SERVER_URL = brandOrigin('api');
const LOGS_URL = 'https://collector.example/api/org/v1/logs';

const LOG_BODY = JSON.stringify({
  resourceLogs: [
    {
      scopeLogs: [
        {
          logRecords: [
            {
              eventName: 'membership.payment.reconciled',
              body: { stringValue: 'sensitive content' },
              attributes: [
                {
                  key: 'app.log.message',
                  value: { stringValue: 'Bearer exposed' },
                },
              ],
            },
          ],
        },
      ],
    },
  ],
});

function productionEnv(calls: TelemetryCall[]): BrowserTelemetryEnv {
  return {
    protection: 'production',
    serverUrl: SERVER_URL,
    observabilityEnvironment: 'prd',
    observabilityLogsUrl: LOGS_URL,
    observabilityCollectorToken: 'fixture-token',
    async fetch(input, init) {
      calls.push({
        url: String(input),
        authorization: new Headers(init?.headers).get('authorization'),
        payload: await new Response(init?.body).json(),
      });
      return new Response(null, { status: 200 });
    },
  };
}

async function postStatus(
  app: Hono<ApiHonoEnv<AuthContext>>,
  path: string,
  headers: Record<string, string>,
  body: string
): Promise<number> {
  return (await app.request(path, { method: 'POST', headers, body })).status;
}

test('browser diagnostics use only configured endpoints and server-held credentials after privacy filtering', async () => {
  const calls: TelemetryCall[] = [];
  const app = new Hono<ApiHonoEnv<AuthContext>>();
  mountBrowserTelemetryIngress(app, productionEnv(calls));
  const headers = {
    origin: resolveWebClientOrigin(SERVER_URL),
    'content-type': 'application/json',
  };
  expect(
    await postStatus(app, '/observability/v1/logs', headers, LOG_BODY)
  ).toBe(200);
  expect(calls).toHaveLength(1);
  expect(calls[0]?.url).toBe(LOGS_URL);
  expect(calls[0]?.authorization).toBe('Bearer fixture-token');
  const serialized = JSON.stringify(calls[0]?.payload);
  expect(serialized).toContain(serviceName('client'));
  expect(serialized).toContain('[redacted]');
  expect(serialized).not.toContain('sensitive content');
  expect(serialized).not.toContain('membership.payment');
  expect(
    await postStatus(app, '/observability/v1/metrics', headers, LOG_BODY)
  ).toBe(503);
  expect(
    await postStatus(
      app,
      '/observability/v1/logs',
      { ...headers, origin: 'https://foreign.example' },
      LOG_BODY
    )
  ).toBe(403);
  expect(await postStatus(app, '/observability/v1/logs', headers, '{}')).toBe(
    422
  );
  expect(calls).toHaveLength(1);
});

test.each([200, 503])(
  'browser telemetry proxy releases HTTP %i acknowledgements',
  async (status) => {
    let canceled = false;
    const http = new HttpResponseScope({
      fetch: async () =>
        new Response(
          new ReadableStream({
            cancel() {
              canceled = true;
            },
          }),
          { status }
        ),
    });
    const app = new Hono<ApiHonoEnv<AuthContext>>();
    mountBrowserTelemetryIngress(app, {
      protection: 'standard',
      serverUrl: null,
      observabilityCollectorUrl: 'https://collector.example/v1/traces',
      fetch: (input, init) => http.fetch(input, init),
    });
    const response = await app.request('/observability/v1/traces', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{}',
    });
    expect(response.status).toBe(status);
    expect(canceled).toBe(true);
    await http.finish();
  }
);

function spanPayload(span: { traceId: string; spanId: string; name: string }) {
  return JSON.stringify({
    resourceSpans: [
      {
        resource: {
          attributes: [
            {
              key: 'service.name',
              value: { stringValue: serviceName('server') },
            },
            {
              key: 'deployment.environment.name',
              value: { stringValue: 'prod' },
            },
            { key: 'service.version', value: { stringValue: '1.2.3' } },
          ],
        },
        scopeSpans: [{ spans: [span] }],
      },
    ],
  });
}

test('browser spans are stated in the deployment that served them, whatever the page claims', async () => {
  // regression: browser-traces-claim-their-own-environment
  const calls: unknown[] = [];
  const app = new Hono<ApiHonoEnv<AuthContext>>();
  mountBrowserTelemetryIngress(app, {
    protection: 'standard',
    serverUrl: null,
    observabilityEnvironment: 'dev',
    observabilityCollectorUrl: 'https://collector.example/v1/traces',
    async fetch(_input, init) {
      calls.push(await new Response(init?.body).json());
      return new Response(null, { status: 200 });
    },
  });
  const span = { traceId: 'a'.repeat(32), spanId: 'b'.repeat(16), name: 'GET' };
  const response = await app.request('/observability/v1/traces', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: spanPayload(span),
  });
  expect(response.status).toBe(200);
  expect(calls[0]).toMatchObject({
    resourceSpans: [
      {
        resource: {
          attributes: expect.arrayContaining([
            {
              key: 'deployment.environment.name',
              value: { stringValue: 'dev' },
            },
            {
              key: 'service.name',
              value: { stringValue: serviceName('client') },
            },
            { key: 'service.version', value: { stringValue: '1.2.3' } },
          ]),
        },
        scopeSpans: [{ spans: [span] }],
      },
    ],
  });
  expect(calls[0]).not.toMatchObject({
    resourceSpans: [
      {
        resource: {
          attributes: expect.arrayContaining([
            {
              key: 'deployment.environment.name',
              value: { stringValue: 'prod' },
            },
          ]),
        },
      },
    ],
  });
});
