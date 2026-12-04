import { describe, expect, test } from 'bun:test';
import { evidenceFreshnessRules } from '@libs/observability-server-ts/evidence-freshness';
import { PIPELINE_ALERTS } from '@libs/observability-server-ts/pipeline-alerts';
import { alertingBinding } from '@libs/observability-server-ts/slo-alerts';
import { metricMeasures } from '@libs/observability-server-ts/slo-live';
import { checkObjectiveSpec } from '@pkgs/openslo-shared-ts/check';
import { measureAlerts } from '@pkgs/openslo-shared-ts/check-alerts';
import { parseOpenSlo } from '@pkgs/openslo-shared-ts/parse';
import type { Samples, Series } from './fake-metrics';
import { fakeMetrics } from './fake-metrics';
import { objectiveFiles, readRepoFile } from './specs';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const WEEK = 7 * 24 * HOUR;
const WEEK_MINUTES = WEEK / MINUTE;
const START = Date.UTC(2026, 10, 1);
const ENV = 'prd';

const RECOVERY = readRepoFile('specs/billing/membership-recovery.openslo.yaml');
const BACKGROUND = readRepoFile('specs/runtime/background-work.openslo.yaml');

const GAUGE_SLIS = [
  'minutes-with-no-membership-change-waiting-over-fifteen-minutes',
  'minutes-within-half-an-hour-of-a-full-recheck',
];
const ROUNDS_SLI = 'membership-rechecks-finishing';

type Outage = { readonly fromMs: number; readonly toMs: number };

function minuteGauge(input: {
  readonly name: string;
  readonly untilMs: number;
  readonly healthy: number;
  readonly outage?: Outage;
}): Samples {
  const points: { atMs: number; value: number }[] = [];
  for (let minute = 0; minute <= WEEK_MINUTES; minute++) {
    const atMs = input.untilMs - WEEK + minute * MINUTE;
    const { outage } = input;
    const stalled =
      outage !== undefined && atMs >= outage.fromMs && atMs < outage.toMs;
    points.push({
      atMs,
      value: stalled
        ? (atMs - (outage?.fromMs ?? atMs)) / 1000 + input.healthy
        : input.healthy,
    });
  }
  return { name: input.name, labels: {}, environment: ENV, points };
}

function recoverySamples(untilMs: number, outage?: Outage): Samples[] {
  return [
    minuteGauge({
      name: 'billing_reconciliation_oldest_age_seconds',
      untilMs,
      healthy: 0,
      ...(outage === undefined ? {} : { outage }),
    }),
    minuteGauge({
      name: 'billing_reconciliation_scan_age_seconds',
      untilMs,
      healthy: 300,
      ...(outage === undefined ? {} : { outage }),
    }),
  ];
}

function rounds(success: number, failure: number): Series[] {
  return [
    {
      name: 'billing_reconciliation_rounds_total',
      labels: { app_outcome: 'success' },
      environment: ENV,
      perSecond: success,
    },
    {
      name: 'billing_reconciliation_rounds_total',
      labels: { app_outcome: 'failure' },
      environment: ENV,
      perSecond: failure,
    },
    {
      name: 'billing_reconciliation_rounds_total',
      labels: { app_outcome: 'provider_unavailable' },
      environment: ENV,
      perSecond: 1,
    },
  ];
}

function binding(input: {
  readonly nowMs: number;
  readonly samples: readonly Samples[];
  readonly series?: readonly Series[];
  readonly slis: readonly string[];
}) {
  return {
    spec: 'live',
    nowMs: () => input.nowMs,
    measure: metricMeasures({
      client: fakeMetrics(input.series ?? [], input.samples),
      environment: ENV,
      slis: input.slis,
    }),
    alerting: alertingBinding(),
  };
}

async function verdicts(input: Parameters<typeof binding>[0], text: string) {
  const checked = await checkObjectiveSpec({ text, binding: binding(input) });
  return Object.fromEntries(checked.results.map((r) => [r.slo, r.evaluation]));
}

async function fastBurn(
  input: Parameters<typeof binding>[0],
  text: string,
  sloName: string
) {
  const parsed = parseOpenSlo(text);
  if (!parsed.ok) throw new Error(parsed.issues.join('\n'));
  const slo = parsed.doc.slos.find((s) => s.name === sloName);
  if (slo === undefined) throw new Error(`no ${sloName}`);
  const results = await measureAlerts({
    doc: parsed.doc,
    slo,
    binding: binding(input),
  });
  const fast = results.find((r) => r.policy.endsWith('fast-burn'));
  if (fast === undefined) throw new Error(`no fast burn for ${sloName}`);
  return fast;
}

const NOW = START + WEEK;
const STALL: Outage = { fromMs: NOW - 2 * HOUR, toMs: NOW - 30 * MINUTE };

describe('membership recovery with webhooks down', () => {
  test('keeps every objective when reconciliation keeps up on its own', async () => {
    const results = await verdicts(
      {
        nowMs: NOW,
        samples: recoverySamples(NOW),
        series: rounds(0.01, 0),
        slis: [...GAUGE_SLIS, ROUNDS_SLI],
      },
      RECOVERY
    );
    for (const name of [
      'no-membership-change-waits-long',
      'memberships-are-rechecked-regularly',
      'membership-rechecks-finish',
    ])
      expect(results[name]?.met, results[name]?.detail).toBe(true);
  });
});

describe('membership recovery: stalls', () => {
  test('breaks when reconciliation stalls long enough for paid changes to wait', async () => {
    const results = await verdicts(
      {
        nowMs: NOW,
        samples: recoverySamples(NOW, STALL),
        slis: GAUGE_SLIS,
      },
      RECOVERY
    );
    expect(results['no-membership-change-waits-long']?.met).toBe(false);
    expect(results['memberships-are-rechecked-regularly']?.met).toBe(false);
  });

  test('a stall pages while it lasts and the page clears once reconciliation catches up', async () => {
    const during = await fastBurn(
      {
        nowMs: STALL.toMs,
        samples: recoverySamples(STALL.toMs, STALL),
        slis: GAUGE_SLIS,
      },
      RECOVERY,
      'no-membership-change-waits-long'
    );
    expect(during.ok).toBe(false);
    const recovered = NOW + 2 * HOUR;
    const after = await fastBurn(
      {
        nowMs: recovered,
        samples: recoverySamples(recovered, STALL),
        slis: GAUGE_SLIS,
      },
      RECOVERY,
      'no-membership-change-waits-long'
    );
    expect(after.ok, after.detail).toBe(true);
  });
});

describe('membership recovery: provider outages', () => {
  test('a provider outage is not a failed recheck', async () => {
    const results = await verdicts(
      {
        nowMs: NOW,
        samples: [],
        series: rounds(0.01, 0),
        slis: [ROUNDS_SLI],
      },
      RECOVERY
    );
    expect(results['membership-rechecks-finish']?.met).toBe(true);
    const failing = await verdicts(
      {
        nowMs: NOW,
        samples: [],
        series: rounds(0.01, 0.001),
        slis: [ROUNDS_SLI],
      },
      RECOVERY
    );
    expect(failing['membership-rechecks-finish']?.met).toBe(false);
  });
});

describe('queued work that never starts', () => {
  const stuck = (untilMs: number, outage?: Outage) => [
    minuteGauge({
      name: 'outbox_ready_age_seconds',
      untilMs,
      healthy: 2,
      ...(outage === undefined ? {} : { outage }),
    }),
  ];
  const SLI = 'minutes-with-no-queued-work-stuck-over-five-minutes';

  test('is seen while it waits, and the page clears once it drains', async () => {
    const healthy = await verdicts(
      { nowMs: NOW, samples: stuck(NOW), slis: [SLI] },
      BACKGROUND
    );
    expect(healthy['queued-work-never-sits-stuck']?.met).toBe(true);
    const broken = await verdicts(
      { nowMs: NOW, samples: stuck(NOW, STALL), slis: [SLI] },
      BACKGROUND
    );
    expect(broken['queued-work-never-sits-stuck']?.met).toBe(false);
    const during = await fastBurn(
      { nowMs: STALL.toMs, samples: stuck(STALL.toMs, STALL), slis: [SLI] },
      BACKGROUND,
      'queued-work-never-sits-stuck'
    );
    expect(during.ok).toBe(false);
    const recovered = NOW + 2 * HOUR;
    const after = await fastBurn(
      { nowMs: recovered, samples: stuck(recovered, STALL), slis: [SLI] },
      BACKGROUND,
      'queued-work-never-sits-stuck'
    );
    expect(after.ok, after.detail).toBe(true);
  });
});

describe('webhook health', () => {
  const WEBHOOK_ALERTS = [
    'billing-callbacks-refused',
    'billing-webhooks-missed',
    'billing-webhooks-late',
    'billing-recheck-backlog',
    'billing-provider-unavailable',
  ];

  test('alerts as degraded performance and never pages', () => {
    for (const key of WEBHOOK_ALERTS) {
      const rule = PIPELINE_ALERTS.find((r) => r.key === key);
      expect(rule?.severity, key).toBe('warning');
      expect(rule?.route, key).toBe('push');
      expect(rule?.expr, key).toContain(
        'deployment_environment_name="__ENVIRONMENT__"'
      );
    }
  });

  test('reads missed webhooks only while none arrive first, and lag only while late ones outnumber them', () => {
    const missed = PIPELINE_ALERTS.find(
      (r) => r.key === 'billing-webhooks-missed'
    );
    expect(missed?.expr).toContain('app_outcome="missed"');
    expect(missed?.expr).toMatch(/\) unless \(.*app_outcome="first"/);
    const late = PIPELINE_ALERTS.find((r) => r.key === 'billing-webhooks-late');
    expect(late?.expr).toMatch(/app_outcome="late".*>= 3\) unless \(/);
  });
});

test('a silent reconciler is the one recovery signal that pages', () => {
  const docs = objectiveFiles().map((f) => f.doc);
  const quiet = evidenceFreshnessRules(docs).filter((r) =>
    r.key.startsWith('slo-')
  );
  const rechecks = quiet.filter((r) =>
    r.covers.includes('memberships-are-rechecked-regularly')
  );
  expect(rechecks.map((r) => r.severity).sort()).toEqual([
    'critical',
    'warning',
  ]);
  expect(rechecks.every((r) => r.production_only)).toBe(true);
  expect(rechecks[0]?.covers.split(',').sort()).toEqual([
    'membership-rechecks-finish',
    'memberships-are-rechecked-regularly',
    'no-membership-change-waits-long',
  ]);
});
