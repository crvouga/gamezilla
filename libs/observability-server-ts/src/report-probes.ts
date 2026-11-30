/**
 * Whether the reports the device and service objectives are judged from
 * reach the metrics backend at all. Those objectives count people's own
 * events, whose silence never alerts (few people use the app at a time), so a
 * broken pipe between a device or the server and the backend would leave
 * them quietly unjudged. The daily Health run asks here instead: the team's
 * own journeys open the app in a real browser and save changes, so a day
 * with no report at all means the reports are lost, not that nobody came.
 */

import {
  EXPERIENCE_TARGET_METRIC,
  SERVICE_TARGET_METRIC,
} from '@pkgs/observability-root-shared-ts/experience-metrics';
import type { PrometheusClient } from '@pkgs/observability-root-shared-ts/prometheus';
import { emittedMetric, seriesNamesOf } from './emitted-metrics';

export type ReportSource = 'devices' | 'background';

const METRIC_OF: Readonly<Record<ReportSource, string>> = {
  devices: EXPERIENCE_TARGET_METRIC.name,
  background: SERVICE_TARGET_METRIC.name,
};

/** How far back a report counts: one daily Health run to the next. */
export const REPORT_WINDOW = '1d';

/** The query counting the series that reported in the window, one number. */
export function reportQuery(source: ReportSource, environment: string): string {
  const [series] = seriesNamesOf(emittedMetric(METRIC_OF[source]));
  if (series === undefined)
    throw new Error(`observability: ${METRIC_OF[source]} stores no series`);
  return `count(count_over_time(${series}{deployment_environment_name="${environment}"}[${REPORT_WINDOW}]))`;
}

/** How many of the source's series reported in the last day; 0 when none. */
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
