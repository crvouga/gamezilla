import type {
  AlertBundle,
  BurnTier,
  ConditionReading,
  PolicyEvaluation,
} from './alert-policy';
import {
  alertedObjective,
  describeReadings,
  evaluatePolicy,
  standardAlerts,
} from './alert-policy';
import type { Counts } from './burn-rate';
import { budgetRemaining } from './burn-rate';
import type { Measurement } from './evaluate';
import type { BurnReading } from './failure';
import type { AlertPolicy, OpenSloDoc, Slo } from './model';
import type {
  AlertingBinding,
  AlertResponse,
  Measure,
  ObjectivesBinding,
} from './registry';
import { parseDuration, withinBounds } from './window';

export type AlertResult = {
  readonly id: string;
  readonly slo: string;
  readonly policy: string;
  readonly ok: boolean;
  readonly detail: string;
  readonly noEvidence?: true;
  readonly firing?: {
    readonly severity: string;
    readonly readings: readonly BurnReading[];
    readonly budgetRemaining: number | null;
    readonly response: AlertResponse;
  };
};

export function alertId(slo: string, policy: string): string {
  return `alert:${slo}:${policy}`;
}

export function bundleFor(
  doc: OpenSloDoc,
  slo: Slo,
  tiers?: readonly BurnTier[]
): AlertBundle {
  if (slo.alertPolicies.length === 0)
    return standardAlerts({ slo, ...(tiers === undefined ? {} : { tiers }) });
  const policies = doc.alertPolicies.filter((p) =>
    slo.alertPolicies.includes(p.name)
  );
  const names = new Set(policies.flatMap((p) => p.conditions));
  return {
    policies,
    conditions: doc.alertConditions.filter((c) => names.has(c.name)),
    targets: doc.alertNotificationTargets,
  };
}

export async function measureAlerts(input: {
  readonly doc: OpenSloDoc;
  readonly slo: Slo;
  readonly binding: ObjectivesBinding;
}): Promise<readonly AlertResult[]> {
  const { doc, slo, binding } = input;
  const alerting = binding.alerting;
  if (alerting === undefined) return [];
  const bundle = bundleFor(doc, slo, alerting.tiers?.(slo));
  const fail = (detail: string) =>
    bundle.policies.map((p) => result(slo, p, false, detail));
  if (slo.objectives.length !== 1) {
    return fail(
      `SLO ${slo.name} has ${String(slo.objectives.length)} objectives; alerts defend exactly one`
    );
  }
  const target = alertedObjective(slo).target;
  const clock = binding.nowMs?.() ?? null;
  const measure = binding.measure[slo.indicator];
  if (clock === null || measure === undefined) {
    return fail(
      `alerting needs the binding's nowMs and a measure for SLI ${slo.indicator}`
    );
  }
  let counts: ReadonlyMap<string, Counts>;
  try {
    counts = await countsByWindow({ slo, bundle, clock, measure });
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : String(cause);
    return fail(`the measure for SLI ${slo.indicator} failed: ${message}`);
  }
  const ofWindow = (window: string): Counts =>
    counts.get(window) ?? { good: 0, total: 0 };
  return bundle.policies.map((policy) =>
    policyResult({
      slo,
      policy,
      evaluation: evaluatePolicy({
        policy,
        conditions: policy.conditions.flatMap((name) =>
          bundle.conditions.filter((c) => c.name === name)
        ),
        target,
        counts: ofWindow,
        minimumEventsPerHour: alerting.minimumEventsPerHour(slo),
      }),
      target,
      alerting,
      windowCounts: ofWindow(slo.timeWindow.duration),
    })
  );
}

async function countsByWindow(input: {
  readonly slo: Slo;
  readonly bundle: AlertBundle;
  readonly clock: number;
  readonly measure: Measure;
}): Promise<Map<string, Counts>> {
  const { slo, bundle, clock, measure } = input;
  const counts = new Map<string, Counts>();
  const windows = new Set([
    slo.timeWindow.duration,
    ...bundle.conditions.map((c) => c.lookbackWindow),
  ]);
  for (const window of windows) {
    const ms = parseDuration(window) ?? 0;
    const bounds = { startMs: clock - ms, endMs: clock };
    counts.set(
      window,
      countsOf(await measure({ nowMs: clock, ...bounds }), bounds)
    );
  }
  return counts;
}

type PolicyJudgement = {
  readonly slo: Slo;
  readonly policy: AlertPolicy;
  readonly evaluation: PolicyEvaluation;
  readonly target: number;
  readonly alerting: AlertingBinding;
  readonly windowCounts: Counts;
};

type Verdict = {
  readonly readings: string;
  readonly budget: string;
  readonly remaining: number | null;
};

function policyResult(input: PolicyJudgement): AlertResult {
  const { slo, policy, evaluation, target, windowCounts } = input;
  const readings = describeReadings(evaluation.readings, target);
  const remaining = budgetRemaining(windowCounts, target);
  const budget = `${percent(remaining)} of the ${slo.timeWindow.duration} error budget remains`;
  const verdict: Verdict = { readings, budget, remaining };
  if (evaluation.state === 'firing') return firingResult(input, verdict);
  if (evaluation.state === 'no-data' && windowCounts.total <= 0) {
    return noEvidenceResult(slo, policy);
  }
  if (evaluation.state === 'no-data') {
    return result(
      slo,
      policy,
      true,
      `no events in the longest lookback window (${String(windowCounts.total)} in the ${slo.timeWindow.duration} window), too quiet to judge; ${budget}`
    );
  }
  const why =
    evaluation.state === 'low-traffic'
      ? 'too little traffic in the longest window to judge'
      : 'not firing';
  return result(slo, policy, true, `${why}: ${readings}; ${budget}`);
}

function firingResult(input: PolicyJudgement, verdict: Verdict): AlertResult {
  const { slo, policy, evaluation, alerting } = input;
  const severity = evaluation.readings[0]?.condition.severity ?? 'alert';
  const response = alerting.respond({
    slo,
    policy,
    lookbackWindow: longestLookback(evaluation.readings),
  });
  return {
    ...result(
      slo,
      policy,
      false,
      `${severity.toUpperCase()} ${slo.name} (${policy.name}) is firing: ${verdict.readings}; ${verdict.budget}. Owner: ${response.owner}. Runbook: ${response.runbook}. Investigate with: ${response.command}`
    ),
    firing: {
      severity,
      readings: evaluation.readings.map((r) => ({
        lookbackWindow: r.condition.lookbackWindow,
        burn: r.burn,
        threshold: r.condition.threshold,
        events: r.counts.total,
      })),
      budgetRemaining: verdict.remaining,
      response,
    },
  };
}

function noEvidenceResult(slo: Slo, policy: AlertPolicy): AlertResult {
  return {
    ...result(
      slo,
      policy,
      false,
      `no evidence: no events were counted over the longest lookback window or the ${slo.timeWindow.duration} window, so no burn rate can be judged (is telemetry reaching the metrics backend?)`
    ),
    noEvidence: true,
  };
}

function longestLookback(readings: readonly ConditionReading[]): string {
  let longest = '';
  let longestMs = -1;
  for (const { condition } of readings) {
    const ms = parseDuration(condition.lookbackWindow) ?? 0;
    if (ms > longestMs) {
      longest = condition.lookbackWindow;
      longestMs = ms;
    }
  }
  return longest;
}

function result(
  slo: Slo,
  policy: AlertPolicy,
  ok: boolean,
  detail: string
): AlertResult {
  return {
    id: alertId(slo.name, policy.name),
    slo: slo.name,
    policy: policy.name,
    ok,
    detail,
  };
}

function percent(share: number | null): string {
  return share === null
    ? 'unknown share'
    : `${String(Math.round(share * 1000) / 10)}%`;
}

function countsOf(
  measurement: Measurement,
  bounds: { readonly startMs: number; readonly endMs: number }
): Counts {
  if (measurement.kind === 'totals') {
    return { good: measurement.good, total: measurement.total };
  }
  if (measurement.kind === 'events') {
    const inside = measurement.events.filter((e) =>
      withinBounds(e.atMs, bounds)
    );
    return {
      good: inside.filter((e) => e.good).length,
      total: inside.length,
    };
  }
  throw new Error(
    'alerts need a ratio indicator measured as events or totals, not samples'
  );
}
