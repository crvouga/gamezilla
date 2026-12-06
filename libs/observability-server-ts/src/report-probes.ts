import { EXPERIENCE_TARGET_METRIC } from '@pkgs/observability-root-shared-ts/experience-metrics';
import { OUTBOX_DRAIN_RUNS_METRIC } from '@pkgs/observability-root-shared-ts/outbox-metrics';
import type { PrometheusClient } from '@pkgs/observability-root-shared-ts/prometheus';
import { emittedMetric, seriesNamesOf } from './emitted-metrics';

export type ReportSource = 'devices' | 'background';

const METRIC_OF: Readonly<Record<ReportSource, string>> = {
  devices: EXPERIENCE_TARGET_METRIC.name,
  background: OUTBOX_DRAIN_RUNS_METRIC.name,
};

export const REPORT_WINDOW = '1d';

export function reportQuery(source: ReportSource, environment: string): string {
  const [series] = seriesNamesOf(emittedMetric(METRIC_OF[source]));
  if (series === undefined)
    throw new Error(`observability: ${METRIC_OF[source]} stores no series`);
  return `count(count_over_time(${series}{deployment_environment_name="${environment}"}[${REPORT_WINDOW}]))`;
}

export async function reportsHeard(input: {
  readonly client: PrometheusClient;
  readonly source: ReportSource;
  readonly environment: string;
  readonly atMs: number;
}): Promise<number> {
  const samples = await input.client.instant(
    reportQuery(input.source, input.environment),
    input.atMs
  );
  return samples.reduce((total, sample) => total + sample.value, 0);
}
