import { expect, test } from 'bun:test';
import {
  compareCanaryToBaseline,
  DEFAULT_CANARY_POLICY,
  isReadinessBody,
  measureWindow,
  type ProbeWindow,
} from '@libs/infra-server-ts/canary';

function windowOf(partial: Partial<ProbeWindow>): ProbeWindow {
  return {
    total: 4,
    failures: 0,
    errorRate: 0,
    latenciesMs: [50],
    p95Ms: 50,
    ...partial,
  };
}

test('isReadinessBody accepts passing readiness documents and rejects shallow or failing ones', () => {
  expect(
    isReadinessBody({
      status: 'pass',
      checks: {
        'postgres:responseTime': [{ status: 'pass', observedValue: 8 }],
      },
    })
  ).toBe(true);
  expect(isReadinessBody({ status: 'ok' })).toBe(false);
  expect(isReadinessBody({ status: 'pass', checks: {} })).toBe(false);
  expect(isReadinessBody({ status: 'pass', checks: { db: [] } })).toBe(false);
  expect(
    isReadinessBody({
      status: 'fail',
      checks: { db: [{ status: 'fail' }] },
    })
  ).toBe(false);
  expect(
    isReadinessBody({
      status: 'pass',
      checks: { db: [{ status: 'fail' }] },
    })
  ).toBe(false);
});

test('measureWindow aggregates error rate, latencies, and p95 across samples', async () => {
  let clock = 1000;
  const durations = [20, 40, 200, 10];
  let call = 0;
  const waits: number[] = [];
  const win = await measureWindow(
    {
      probe: async () => {
        const idx = call++;
        clock += durations[idx] ?? 10;
        return idx !== 2;
      },
      sleep: async (ms) => {
        waits.push(ms);
      },
      now: () => clock,
    },
    ['https://app.test/api/health/ready'],
    { samples: 4, intervalMs: 500, probeTimeoutMs: 5000 }
  );
  expect(waits).toEqual([500, 500, 500]);
  expect(win.total).toBe(4);
  expect(win.failures).toBe(1);
  expect(win.errorRate).toBe(0.25);
  expect(win.latenciesMs).toEqual([10, 20, 40, 200]);
  expect(win.p95Ms).toBe(200);
});

test('compareCanaryToBaseline passes healthy canaries and rejects error or latency regressions', () => {
  const pass = compareCanaryToBaseline(
    windowOf({ p95Ms: 40 }),
    windowOf({ p95Ms: 90 }),
    DEFAULT_CANARY_POLICY
  );
  expect(pass.ok).toBe(true);

  const errorRegression = compareCanaryToBaseline(
    windowOf({ total: 4, failures: 0, errorRate: 0 }),
    windowOf({ total: 4, failures: 1, errorRate: 0.25 }),
    DEFAULT_CANARY_POLICY
  );
  expect(errorRegression.ok).toBe(false);

  const latencyRegression = compareCanaryToBaseline(
    windowOf({ p95Ms: 100, latenciesMs: [100] }),
    windowOf({ p95Ms: 1200, latenciesMs: [1200, 1200, 1200, 1200] }),
    DEFAULT_CANARY_POLICY
  );
  expect(latencyRegression.ok).toBe(false);

  const ceilingBreach = compareCanaryToBaseline(
    windowOf({ p95Ms: 2500, latenciesMs: [2500] }),
    windowOf({ p95Ms: 4200, latenciesMs: [4200, 4200, 4200, 4200] }),
    DEFAULT_CANARY_POLICY
  );
  expect(ceilingBreach.ok).toBe(false);
});

test('compareCanaryToBaseline tolerates a lone slow probe but not a sustained slowdown (issue #2022)', () => {
  const baseline = windowOf({ p95Ms: 277, latenciesMs: [250, 277] });
  const loneOutlier = compareCanaryToBaseline(
    baseline,
    windowOf({
      total: 8,
      latenciesMs: [240, 250, 260, 270, 280, 290, 300, 1331],
      p95Ms: 1331,
    }),
    DEFAULT_CANARY_POLICY
  );
  expect(loneOutlier.ok).toBe(true);

  const sustained = compareCanaryToBaseline(
    baseline,
    windowOf({
      total: 8,
      latenciesMs: [240, 250, 260, 270, 280, 290, 1300, 1331],
      p95Ms: 1331,
    }),
    DEFAULT_CANARY_POLICY
  );
  expect(sustained.ok).toBe(false);
});
