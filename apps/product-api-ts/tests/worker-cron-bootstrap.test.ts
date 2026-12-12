import { expect, test } from 'bun:test';
import { join } from 'node:path';
import { SERVER_SERVICE_NAME } from '@libs/observability-shared-ts/service-names';
import { spawnOwned } from '@pkgs/dev-owner-server-ts/dev-owner-spawn';

async function runWorker(...args: string[]) {
  const child = spawnOwned(
    process.execPath,
    [
      '--no-env-file',
      join(import.meta.dir, 'worker-cron-bootstrap.fixture.ts'),
      ...args,
    ],
    { stdio: ['ignore', 'pipe', 'pipe'] }
  );
  let stdout = '';
  let stderr = '';
  child.stdout?.on('data', (chunk) => {
    stdout += String(chunk);
  });
  child.stderr?.on('data', (chunk) => {
    stderr += String(chunk);
  });
  const code = await new Promise((resolve, reject) => {
    child.once('error', reject);
    child.once('close', resolve);
  });
  expect(code, stderr).toBe(0);
  const messages = stderr
    .trim()
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line));
  const lastLine = stdout.trim().split('\n').at(-1) ?? '';
  const result = JSON.parse(lastLine);
  return { messages, result };
}

test('incomplete purchase credentials disable checkout without blocking the worker', async () => {
  const { messages, result } = await runWorker('--partial-billing');
  expect(messages).toContainEqual(
    expect.objectContaining({
      level: 'error',
      msg: 'Invalid billing configuration. Purchases are disabled.',
    })
  );
  expect(result).toMatchObject({ composed: 1, queried: true });
}, 60_000);

// regression: worker-cron-cold-outbox-registry
test('deployed cron exports bounded metrics and releases each database session', async () => {
  const { messages, result } = await runWorker();
  expect(messages).toContainEqual(
    expect.objectContaining({
      level: 'warn',
      msg: 'no billing provider configured; billing routes will return 503',
    })
  );
  expect(result).toMatchObject({
    composed: 1,
    queried: true,
    closed: 2,
    fetchMetricExports: 0,
  });
  expect(result.metrics).toHaveLength(2);
  expectScheduledMetrics(result.metrics);
}, 60_000);

function expectScheduledMetrics(
  payloads: ReadonlyArray<{
    resourceMetrics: [
      {
        resource: { attributes: unknown };
        scopeMetrics: [{ metrics: unknown[] }];
      },
    ];
  }>
) {
  const attribute = (key: string, stringValue: string) => ({
    key,
    value: { stringValue },
  });
  for (const [index, payload] of payloads.entries()) {
    const [entry] = payload.resourceMetrics;
    expect(entry.resource.attributes).toEqual([
      attribute('service.name', SERVER_SERVICE_NAME),
      attribute('service.instance.id', 'scheduled'),
      attribute('deployment.environment.name', 'prd'),
    ]);
    const [scope] = entry.scopeMetrics;
    expect(scope.metrics).toHaveLength(2);
    for (const { name, dimensions } of [
      {
        name: 'outbox.drain.runs',
        dimensions: [attribute('app.outcome', 'success')],
      },
      { name: 'telemetry.pipeline.heartbeat', dimensions: [] },
    ]) {
      expect(scope.metrics).toContainEqual(
        expect.objectContaining({
          name,
          sum: expect.objectContaining({
            aggregationTemporality: 2,
            isMonotonic: true,
            dataPoints: [
              expect.objectContaining({
                asDouble: index + 1,
                attributes: [
                  attribute('deployment.environment.name', 'prd'),
                  ...dimensions,
                ],
              }),
            ],
          }),
        })
      );
    }
  }
}
