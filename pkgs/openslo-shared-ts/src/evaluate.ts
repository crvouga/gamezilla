import type { Objective, Operator, Sli, Slo } from './model';
import type { WindowBounds } from './window';
import { parseDuration, windowBounds, withinBounds } from './window';

export type Measurement =
  | {
      readonly kind: 'events';
      readonly events: readonly {
        readonly atMs: number;
        readonly good: boolean;
      }[];
    }
  | {
      readonly kind: 'samples';
      readonly samples: readonly {
        readonly atMs: number;
        readonly value: number;
      }[];
    }
  | {
      readonly kind: 'totals';
      readonly good: number;
      readonly total: number;
    };

export type Evaluation = {
  readonly met: boolean;
  readonly observed: number | null;
  readonly target: number;
  readonly considered: number;
  readonly detail: string;
  readonly noEvidence?: true;
};

export type EvaluateInput = {
  readonly slo: Slo;
  readonly sli: Sli;
  readonly objective: Objective;
  readonly measurement: Measurement;
  readonly nowMs: number;
};

const EPSILON = 1e-9;

type Outcome = { readonly atMs: number; readonly good: boolean };

export function compare(op: Operator, left: number, right: number): boolean {
  switch (op) {
    case 'lt':
      return left < right;
    case 'lte':
      return left <= right;
    case 'gt':
      return left > right;
    case 'gte':
      return left >= right;
  }
}

export function evaluateObjective(input: EvaluateInput): Evaluation {
  const { objective } = input;
  if (input.measurement.kind === 'totals') return evaluateTotals(input);
  const outcomes = toOutcomes(input);
  if (typeof outcomes === 'string') {
    return notMet(objective, 0, outcomes);
  }
  const bounds = windowBounds(input.slo, input.nowMs);
  const inWindow = outcomes.filter((o) => withinBounds(o.atMs, bounds));
  const span = describeBounds(bounds);
  if (inWindow.length === 0) {
    return {
      ...notMet(
        objective,
        0,
        `no evidence: no ${unitOf(input.sli)} in the window ${span}`
      ),
      noEvidence: true,
    };
  }
  const counted =
    input.slo.budgetingMethod === 'Timeslices'
      ? countSlices(inWindow, objective, bounds)
      : countOccurrences(inWindow, goodWhen(input));
  const observed = counted.good / counted.total;
  const met = observed + EPSILON >= objective.target;
  return {
    met,
    observed,
    target: objective.target,
    considered: inWindow.length,
    detail: `observed ${formatRatio(observed)} (${counted.label}) vs target ${formatRatio(objective.target)} over ${span}: ${met ? 'met' : 'not met'}`,
  };
}

function evaluateTotals(input: EvaluateInput): Evaluation {
  const { objective, sli, slo, measurement } = input;
  if (measurement.kind !== 'totals') return notMet(objective, 0, 'not totals');
  if (sli.metric.kind !== 'ratio') {
    return notMet(
      objective,
      0,
      `SLI ${sli.name} is a threshold indicator and is measured as samples, but the measure returned totals`
    );
  }
  if (slo.budgetingMethod !== 'Occurrences') {
    return notMet(
      objective,
      0,
      `totals can only be judged by Occurrences; SLO ${slo.name} is budgeted by ${slo.budgetingMethod}, which needs the events' times`
    );
  }
  const { good, total } = measurement;
  const span = describeBounds(windowBounds(slo, input.nowMs));
  if (
    !Number.isFinite(good) ||
    !Number.isFinite(total) ||
    good < 0 ||
    good > total
  ) {
    return notMet(
      objective,
      0,
      `invalid totals: ${String(good)} good of ${String(total)}`
    );
  }
  if (total === 0) {
    return {
      ...notMet(objective, 0, `no evidence: no events in the window ${span}`),
      noEvidence: true,
    };
  }
  const observed = good / total;
  const met = observed + EPSILON >= objective.target;
  return {
    met,
    observed,
    target: objective.target,
    considered: total,
    detail: `observed ${formatRatio(observed)} (${String(good)}/${String(total)} good events) vs target ${formatRatio(objective.target)} over ${span}: ${met ? 'met' : 'not met'}`,
  };
}

function toOutcomes(input: EvaluateInput): readonly Outcome[] | string {
  const { sli, objective, measurement } = input;
  if (measurement.kind === 'totals') return 'totals are judged separately';
  if (sli.metric.kind === 'ratio') {
    if (measurement.kind !== 'events') {
      return `SLI ${sli.name} is a ratio indicator and is measured as events, but the measure returned ${measurement.kind}`;
    }
    return measurement.events;
  }
  if (measurement.kind !== 'samples') {
    return `SLI ${sli.name} is a threshold indicator and is measured as samples, but the measure returned ${measurement.kind}`;
  }
  const { op, value } = objective;
  if (op === null || value === null) {
    return `objective "${objective.displayName}" on threshold SLI ${sli.name} has no op and value`;
  }
  return measurement.samples.map((sample) => ({
    atMs: sample.atMs,
    good: compare(op, sample.value, value),
  }));
}

function countOccurrences(
  outcomes: readonly Outcome[],
  unit: string
): { readonly good: number; readonly total: number; readonly label: string } {
  const good = outcomes.filter((o) => o.good).length;
  return {
    good,
    total: outcomes.length,
    label: `${String(good)}/${String(outcomes.length)} ${unit}`,
  };
}

function goodWhen(input: EvaluateInput): string {
  const { op, value } = input.objective;
  return input.sli.metric.kind === 'ratio' || op === null || value === null
    ? 'good events'
    : `samples ${op} ${String(value)}`;
}

function countSlices(
  outcomes: readonly Outcome[],
  objective: Objective,
  bounds: WindowBounds
): { readonly good: number; readonly total: number; readonly label: string } {
  const sliceMs = parseDuration(objective.timeSliceWindow ?? '');
  const sliceTarget = objective.timeSliceTarget;
  if (sliceMs === null || sliceTarget === null) {
    throw new Error(
      `openslo: Timeslices objective "${objective.displayName}" has no timeSliceWindow/timeSliceTarget`
    );
  }
  const slices = new Map<number, { good: number; total: number }>();
  for (const outcome of outcomes) {
    const index = Math.floor((outcome.atMs - bounds.startMs) / sliceMs);
    const slice = slices.get(index) ?? { good: 0, total: 0 };
    slice.total += 1;
    if (outcome.good) slice.good += 1;
    slices.set(index, slice);
  }
  const good = [...slices.values()].filter(
    (slice) => slice.good / slice.total + EPSILON >= sliceTarget
  ).length;
  return {
    good,
    total: slices.size,
    label: `${String(good)}/${String(slices.size)} good ${objective.timeSliceWindow ?? ''} slices at ${formatRatio(sliceTarget)}, ${String(outcomes.length)} events`,
  };
}

function notMet(
  objective: Objective,
  considered: number,
  detail: string
): Evaluation {
  return {
    met: false,
    observed: null,
    target: objective.target,
    considered,
    detail,
  };
}

function unitOf(sli: Sli): string {
  return sli.metric.kind === 'ratio' ? 'events' : 'samples';
}

function formatRatio(ratio: number): string {
  return String(Number(ratio.toPrecision(6)));
}

function describeBounds(bounds: WindowBounds): string {
  return `[${isoOf(bounds.startMs)}, ${isoOf(bounds.endMs)}]`;
}

function isoOf(ms: number): string {
  return Number.isFinite(ms) && Math.abs(ms) <= 8.64e15
    ? new Date(ms).toISOString()
    : String(ms);
}
