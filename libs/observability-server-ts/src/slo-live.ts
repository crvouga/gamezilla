import { ObservabilitySecretName } from '@libs/observability-shared-ts/secret-names';
import type { PrometheusClient } from '@pkgs/observability-root-shared-ts/prometheus';
import { PrometheusQueryError } from '@pkgs/observability-root-shared-ts/prometheus';
import type { Measure } from '@pkgs/openslo-shared-ts/registry';
import { labelOf } from './emitted-metrics';
import type { MetricIndicator } from './slo-indicators';
import { isSampled, metricIndicators } from './slo-indicators';
import { sampleSelector, windowQueries } from './slo-promql';
import { SYNTHETIC_CHECK_DIMENSION } from './synthetic-checks';

export type MetricSettings = {
  readonly baseUrl: string;
  readonly user: string;
  readonly token: string;
};

const NAMES = [
  ObservabilitySecretName.prometheusUrl,
  ObservabilitySecretName.prometheusUser,
  ObservabilitySecretName.tempoToken,
] as const;

export function metricSettings(
  vars: Readonly<Record<string, string | undefined>>
): MetricSettings {
  const missing = NAMES.filter((name) => (vars[name]?.trim() ?? '') === '');
  if (missing.length > 0) {
    throw new PrometheusQueryError(
      `${missing.join(', ')} ${missing.length === 1 ? 'is' : 'are'} not set in the environment's secrets. The service level objectives read the metrics backend with the stack's read token; Release stores these once foundation has been applied, and \`bun run secrets:seed\` shows what a store holds.`
    );
  }
  return {
    baseUrl: vars[ObservabilitySecretName.prometheusUrl]?.trim() ?? '',
    user: vars[ObservabilitySecretName.prometheusUser]?.trim() ?? '',
    token: vars[ObservabilitySecretName.tempoToken]?.trim() ?? '',
  };
}

export function metricMeasures(input: {
  readonly client: PrometheusClient;
  readonly environment: string;
  readonly slis: readonly string[];
}): Readonly<Record<string, Measure>> {
  if (input.environment.trim() === '') {
    throw new Error('observability: metric measures need an environment');
  }
  const cache = new Map<string, Promise<number>>();
  const sum = (query: string, atMs: number): Promise<number> => {
    const key = `${String(atMs)} ${query}`;
    const found = cache.get(key);
    if (found !== undefined) return found;
    const answer = input.client
      .instant(query, atMs)
      .then((samples) => total(samples.map((s) => s.value)));
    cache.set(key, answer);
    return answer;
  };
  const measures: Record<string, Measure> = {};
  for (const sli of input.slis) {
    const indicator = metricIndicators().find((i) => i.sli === sli);
    if (indicator === undefined) {
      throw new Error(`observability: no metric indicator named ${sli}`);
    }
    measures[sli] = isSampled(indicator)
      ? samplesOf(indicator, input.environment, input.client)
      : measureOf(indicator, input.environment, sum);
  }
  return measures;
}

function runOf(indicator: MetricIndicator, atMs: number): number {
  return indicator.cadence === 'sparse' ? atMs : Math.floor(atMs / 60_000);
}

function goodSample(indicator: MetricIndicator, value: number): boolean {
  if (!Number.isFinite(value)) {
    throw new PrometheusQueryError(
      `Prometheus answered ${String(value)} for a check's sample`
    );
  }
  return indicator.kind === 'sample-under'
    ? value <= indicator.underSeconds
    : value >= 1;
}

function samplesOf(
  indicator: MetricIndicator,
  environment: string,
  client: PrometheusClient
): Measure {
  return async ({ startMs, endMs }) => {
    const seconds = Math.round((endMs - startMs) / 1000);
    const series = await client.series(
      sampleSelector({ indicator, window: `${String(seconds)}s`, environment }),
      endMs
    );
    const expected =
      indicator.scope.find(
        (scope) => scope.dimension === SYNTHETIC_CHECK_DIMENSION
      )?.values ?? [];
    const runs = new Map<
      number,
      { atMs: number; good: boolean; checks: Set<string> }
    >();
    for (const each of series) {
      for (const point of each.points) {
        const key = runOf(indicator, point.atMs);
        const good = goodSample(indicator, point.value);
        const seen = runs.get(key);
        const checks = seen?.checks ?? new Set<string>();
        const check = each.labels[labelOf(SYNTHETIC_CHECK_DIMENSION)];
        if (check !== undefined) checks.add(check);
        runs.set(key, {
          checks,
          atMs: Math.max(seen?.atMs ?? point.atMs, point.atMs),
          good: (seen?.good ?? true) && good,
        });
      }
    }
    const events = [...runs.values()]
      .map((run) => ({
        atMs: run.atMs,
        good: run.good && expected.every((check) => run.checks.has(check)),
      }))
      .sort((a, b) => a.atMs - b.atMs);
    return { kind: 'events', events };
  };
}

function measureOf(
  indicator: MetricIndicator,
  environment: string,
  sum: (query: string, atMs: number) => Promise<number>
): Measure {
  return async ({ startMs, endMs }) => {
    const seconds = Math.round((endMs - startMs) / 1000);
    const queries = windowQueries({
      indicator,
      window: `${String(seconds)}s`,
      environment,
    });
    const [good, all] = await Promise.all([
      sum(queries.good, endMs),
      sum(queries.total, endMs),
    ]);
    return { kind: 'totals', good: Math.min(good, all), total: all };
  };
}

function total(values: readonly number[]): number {
  let sum = 0;
  for (const value of values) {
    if (!Number.isFinite(value) || value < 0) {
      throw new PrometheusQueryError(
        `Prometheus answered ${String(value)} for a count of events`
      );
    }
    sum += value;
  }
  return sum;
}
