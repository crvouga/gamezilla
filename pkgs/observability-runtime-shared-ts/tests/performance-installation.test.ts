import { afterEach, expect, test } from 'bun:test';
import { metrics } from '@opentelemetry/api';
import { experienceEnabled } from '@pkgs/observability-root-shared-ts/experience-metrics';
import { syncPerformanceEnabled } from '@pkgs/observability-root-shared-ts/metric-contract';
import { createSignals } from '@pkgs/observability-runtime-shared-ts/signals';

afterEach(() => metrics.disable());
const options = {
  serviceName: 'test',
  serviceVersion: '1',
  buildSha: 'test',
  environment: 'dev' as const,
  monotonicNow: () => 0,
};

test('a trace-only runtime does not enable performance database observations', async () => {
  const runtime = createSignals(options, true);
  try {
    expect(syncPerformanceEnabled()).toBe(false);
  } finally {
    await runtime.shutdown();
  }
});

const metricExporter = {
  export: (
    _data: unknown,
    callback: (result: { readonly code: number }) => void
  ) => callback({ code: 0 }),
  forceFlush: async () => {},
  shutdown: async () => {},
};

test('only a device runtime with metrics records what people experience', async () => {
  const server = createSignals({ ...options, metricExporter }, true);
  expect(experienceEnabled()).toBe(false);
  await server.shutdown();
  const traceOnly = createSignals(
    { ...options, experiencePlatform: 'android' },
    true
  );
  expect(experienceEnabled()).toBe(false);
  await traceOnly.shutdown();
  const device = createSignals(
    { ...options, metricExporter, experiencePlatform: 'web' },
    true
  );
  expect(experienceEnabled()).toBe(true);
  await device.shutdown();
  expect(experienceEnabled()).toBe(false);
});

test('a metrics runtime owns the performance recorder until shutdown', async () => {
  const runtime = createSignals(
    {
      ...options,
      metricExporter: {
        export: (_data, callback) => callback({ code: 0 }),
        forceFlush: async () => {},
        shutdown: async () => {},
      },
    },
    true
  );
  expect(syncPerformanceEnabled()).toBe(true);
  await runtime.shutdown();
  expect(syncPerformanceEnabled()).toBe(false);
});
