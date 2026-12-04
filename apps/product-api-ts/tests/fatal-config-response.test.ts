import { expect, test } from 'bun:test';
import productServer from '@apps/product-api-ts/product-server';
import type { ApiWorkerEnv } from '@libs/app-root-shared-ts/env';
import type { ExecutionContext } from '@libs/app-root-shared-ts/worker-handler';

const ctx: ExecutionContext = {
  waitUntil: () => {},
  passThroughOnException: () => {},
};

async function boot(protection: 'production') {
  const env: ApiWorkerEnv = { DEPLOYMENT_PROTECTION: protection };
  const response = await productServer.fetch(
    new Request('https://api.example/api/query', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ queries: [] }),
    }),
    env,
    ctx
  );
  const body: unknown = await response.json();
  return { status: response.status, body };
}

// regression: misconfiguration-reason-public-in-production
test('production answers a boot failure without naming its configuration', async () => {
  const production = await boot('production');
  expect(production.status).toBe(503);
  expect(production.body).toEqual({ error: 'api misconfigured' });
});
