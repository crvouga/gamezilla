import { expect, test } from 'bun:test';
import {
  diagnosticsEnd,
  planetScaleTarget,
  saveHangQueries,
  summarizeIndexMetadata,
  summarizeTraceHits,
} from '../src/production-diagnostics';
import { collectProductionDiagnostics } from '../src/production-diagnostics-io';

const end = '2026-12-07T00:37:15Z';
const now = Date.parse(end);
const identity = JSON.stringify({
  technical: { namespace: 'product' },
  external: { planetscaleOrganization: 'account' },
});

test('fixed production windows accept UTC seconds and reject malformed or out-of-range ends', () => {
  const seconds = diagnosticsEnd(end, now);
  expect(diagnosticsEnd('', now)).toBe(seconds);
  expect(() => diagnosticsEnd('2026-11-30T00:37:14Z', now)).toThrow();
  expect(() => diagnosticsEnd('2026-12-07T00:37:16Z', now)).toThrow();
  expect(() => diagnosticsEnd('2026-11-31T00:37:15Z', now)).toThrow();
  expect(() => diagnosticsEnd(end.concat('&q={true}'), now)).toThrow();
  const queries = saveHangQueries(seconds);
  expect(queries.map((query) => query.params.get('start'))).toEqual([
    String(seconds - 300),
    String(seconds - 300),
    String(seconds - 3600),
    String(seconds - 3600),
  ]);
  for (const query of queries) {
    expect(query.params.get('q')).toContain(
      'resource."deployment.environment.name" = "prd"'
    );
    expect(query.params.get('q')).toContain('span:name = "sync.batch.flush"');
    expect(query.params.get('limit')).toBe('20');
    expect(query.params.get('end')).toBe(String(seconds));
  }
});

test('catalog metadata and Tempo output omit raw comments, attributes, and malformed identifiers', () => {
  const name = 'autoidx_example_01234567';
  expect(summarizeIndexMetadata(name, 'raw inventory')).toBeNull();
  expect(
    summarizeIndexMetadata(name, JSON.stringify({ name: 'different_index' }))
  ).toBeNull();
  expect(
    summarizeIndexMetadata(
      name,
      JSON.stringify({
        name,
        deprecatedAt: 123,
        usageAtDeprecation: 3,
        payload: 'private',
      })
    )
  ).toEqual({ deprecatedAt: 123, usageAtDeprecation: 3 });
  const id = 'ab'.repeat(16);
  expect(
    summarizeTraceHits({
      traces: [
        {
          traceID: id,
          startTimeUnixNano: '123456',
          durationMs: 1024,
          rootTraceName: 'private',
        },
        { traceID: 'invalid-id' },
      ],
    })
  ).toEqual({
    capped: false,
    traces: [{ id, startTimeUnixNano: '123456', durationMs: 1024 }],
  });
  expect(
    summarizeTraceHits({
      traces: Array.from({ length: 25 }, () => ({ traceID: id })),
    }).traces
  ).toHaveLength(20);
});

test('diagnostics use fixed authenticated GETs and isolate sanitized failures', async () => {
  const requests: string[] = [];
  const result = await collectProductionDiagnostics({
    env: {
      DIAGNOSTICS_PRODUCT_IDENTITY: identity,
      DIAGNOSTICS_WINDOW_END: end,
      PLANETSCALE_SERVICE_TOKEN_ID: 'test-token-id',
      PLANETSCALE_SERVICE_TOKEN: 'test-token-value',
      OBS_TEMPO_URL: 'https://tempo.example/tempo',
      OBS_TEMPO_TOKEN: 'tempo-token-value',
    },
    now,
    signal: new AbortController().signal,
    fetch: async (input, init) => {
      const url = new URL(input);
      requests.push(url.pathname);
      expect(init.method).toBeUndefined();
      expect(init.redirect).toBe('error');
      const auth = new Headers(init.headers).get('authorization');
      if (url.hostname === 'tempo.example') {
        expect(auth).toBe('Bearer tempo-token-value');
        return Response.json({ traces: [] });
      }
      expect(auth).toBe('test-token-id:test-token-value');
      if (url.pathname.endsWith('/extensions')) {
        return new Response('private upstream error', { status: 403 });
      }
      return Response.json([
        {
          name: 'shared_preload_libraries',
          value: 'pginsights',
          default_value: '',
          restart: true,
        },
        { name: 'other_parameter', value: 'private override' },
      ]);
    },
  });
  const target = new URL(planetScaleTarget(identity)).pathname;
  expect(target).toBe(
    '/v1/organizations/account/databases/product-production-pg/branches/main'
  );
  expect(requests.sort()).toEqual(
    [
      target.concat('/extensions'),
      target.concat('/parameters'),
      ...Array.from({ length: 4 }, () => '/tempo/api/search'),
    ].sort()
  );
  expect(result.ok).toBe(false);
  expect(result.text).toContain('HTTP 403');
  expect(result.text).toContain('shared_preload_libraries');
  expect(result.text).toContain('other_parameter');
  expect(result.text).toContain('Save-hang Tempo samples');
  expect(result.text).not.toMatch(/private|token-value/);
  expect(() =>
    planetScaleTarget(identity.replace('account', 'account/../other'))
  ).toThrow();
});
