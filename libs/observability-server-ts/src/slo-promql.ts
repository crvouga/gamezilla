import type { EmittedMetric } from './emitted-metrics';
import { emittedMetric, labelOf } from './emitted-metrics';
import type { Matcher, MetricIndicator } from './slo-indicators';

function clause(matcher: Matcher): string {
  const label = labelOf(matcher.dimension);
  const [only] = matcher.values;
  if (matcher.values.length === 1 && only !== undefined) {
    return `${label}${matcher.op === 'is' ? '=' : '!='}${JSON.stringify(only)}`;
  }
  return `${label}${matcher.op === 'is' ? '=~' : '!~'}${JSON.stringify(matcher.values.join('|'))}`;
}

function selector(series: string, clauses: readonly string[]): string {
  return `${series}{${clauses.join(',')}}`;
}

export function bucketLabel(seconds: number): string {
  return JSON.stringify(String(seconds));
}

export function scopeClauses(input: {
  readonly metric: EmittedMetric;
  readonly scope: readonly Matcher[];
  readonly environment: string;
}): readonly string[] {
  const { metric, scope, environment } = input;
  if (metric.environment.kind === 'label') {
    return [
      `${metric.environment.label}=${JSON.stringify(environment)}`,
      ...scope.map(clause),
    ];
  }
  const jobs = scope.find((m) => m.dimension === 'job' && m.op === 'is');
  const checks = jobs === undefined ? '.+' : `(${jobs.values.join('|')})`;
  return [
    `job=~${JSON.stringify(`${checks}-${environment}`)}`,
    ...scope.filter((m) => m !== jobs).map(clause),
  ];
}

function sum(by: string | null): string {
  return by === null ? 'sum' : `sum by (${by})`;
}

export function counterCount(input: {
  readonly series: string;
  readonly clauses: readonly string[];
  readonly window: string;
  readonly by?: string | null;
}): string {
  const { series, clauses, window } = input;
  const total = sum(input.by ?? null);
  const picked = selector(series, clauses);
  const grown = `${total}(increase(${picked}[${window}]))`;
  const first = `${total}(min_over_time(${picked}[${window}]) unless min_over_time(${picked}[${window}] offset ${window}))`;
  return `((${grown} + ${first}) or ${grown} or ${first})`;
}

export type WindowQueries = {
  readonly good: string;
  readonly total: string;
};

const SAMPLE_STEP = '1m';

export function windowQueries(input: {
  readonly indicator: MetricIndicator;
  readonly window: string;
  readonly environment: string;
  readonly by?: string | null;
}): WindowQueries {
  const { indicator, window, environment } = input;
  const by = input.by ?? null;
  const metric = emittedMetric(indicator.metric);
  const scope = scopeClauses({
    metric,
    scope: indicator.scope,
    environment,
  });
  const { series } = metric;
  if (indicator.kind === 'counter-ratio' && series.kind === 'counter') {
    const count = (clauses: readonly string[]) =>
      counterCount({ series: series.total, clauses, window, by });
    return {
      good: count([...scope, ...indicator.good.map(clause)]),
      total: count(scope),
    };
  }
  if (indicator.kind === 'histogram-under' && series.kind === 'histogram') {
    const count = (name: string, clauses: readonly string[]) =>
      counterCount({ series: name, clauses, window, by });
    return {
      good: count(series.bucket, [
        ...scope,
        `le=${bucketLabel(indicator.underSeconds)}`,
      ]),
      total: count(series.count, scope),
    };
  }
  if (indicator.kind === 'sample-share' && series.kind === 'gauge') {
    const picked = `${selector(series.value, scope)}[${window}]`;
    return {
      good: `${sum(by)}(sum_over_time(${picked}))`,
      total: `${sum(by)}(count_over_time(${picked}))`,
    };
  }
  if (indicator.kind === 'sample-under' && series.kind === 'gauge') {
    const picked = selector(series.value, scope);
    return {
      good: `${sum(by)}(sum_over_time((${picked} <= bool ${numberText(indicator.underSeconds)})[${window}:${SAMPLE_STEP}]))`,
      total: `${sum(by)}(count_over_time(${picked}[${window}:${SAMPLE_STEP}]))`,
    };
  }
  throw new Error(
    `observability: indicator ${indicator.sli} (${indicator.kind}) does not fit metric ${indicator.metric} (${series.kind})`
  );
}

export function sliceLabel(indicator: MetricIndicator): string | null {
  return indicator.sliceBy === null ? null : labelOf(indicator.sliceBy);
}

export function sampleSelector(input: {
  readonly indicator: MetricIndicator;
  readonly window: string;
  readonly environment: string;
}): string {
  const { indicator, window, environment } = input;
  const metric = emittedMetric(indicator.metric);
  if (
    (indicator.kind !== 'sample-share' && indicator.kind !== 'sample-under') ||
    metric.series.kind !== 'gauge'
  ) {
    throw new Error(
      `observability: indicator ${indicator.sli} is not a share of samples`
    );
  }
  return `${selector(metric.series.value, scopeClauses({ metric, scope: indicator.scope, environment }))}[${window}]`;
}

function share(good: string, total: string): string {
  return `((${good}) or (${total}) * 0) / (${total})`;
}

export function burnExpression(input: {
  readonly queries: WindowQueries;
  readonly target: number;
}): string {
  const { good, total } = input.queries;
  return `((1 - ${share(good, total)}) / ${numberText(1 - input.target)})`;
}

export function budgetRemainingExpression(input: {
  readonly queries: WindowQueries;
  readonly target: number;
}): string {
  return `(1 - ${burnExpression(input)})`;
}

export function badCount(queries: WindowQueries): string {
  return `((${queries.total}) - ((${queries.good}) or (${queries.total}) * 0))`;
}

export function numberText(value: number): string {
  return String(Number(value.toPrecision(12)));
}
