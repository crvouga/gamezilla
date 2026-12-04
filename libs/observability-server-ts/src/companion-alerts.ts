import { alertedObjective } from '@pkgs/openslo-shared-ts/alert-policy';
import type { OpenSloDoc } from '@pkgs/openslo-shared-ts/model';
import {
  ENVIRONMENT_PLACEHOLDER,
  exploreLookback,
  logsPath,
  tracesPath,
} from './alert-links';
import type { AlertRule } from './alert-rule';
import { ruleKey } from './alert-rule';
import { emittedMetric } from './emitted-metrics';
import {
  investigationCommand,
  metricBackedSlos,
  metricIndicatorOf,
  REPOSITORY_URL,
  routeOf,
  runbookFor,
  tierOf,
} from './slo-alerts';
import {
  badCount,
  budgetRemainingExpression,
  scopeClauses,
  sliceLabel,
  windowQueries,
} from './slo-promql';
import { PROBE_CERT_EXPIRY_METRIC, PROBE_CHECKS } from './synthetic-monitoring';

function blank(): Pick<
  AlertRule,
  | 'slo'
  | 'covers'
  | 'slice_label'
  | 'budget_spent'
  | 'burn_threshold'
  | 'budget_expr'
> {
  return {
    slo: '',
    covers: '',
    slice_label: '',
    budget_spent: '',
    burn_threshold: 0,
    budget_expr: '',
  };
}

export function failureCountRules(
  docs: readonly OpenSloDoc[]
): readonly AlertRule[] {
  return metricBackedSlos(docs).flatMap((slo): AlertRule[] => {
    const indicator = metricIndicatorOf(slo);
    const count = indicator.failureCounts;
    if (count === undefined) return [];
    const by = sliceLabel(indicator);
    const queries = (split: string | null) =>
      windowQueries({
        indicator,
        window: count.window,
        environment: ENVIRONMENT_PLACEHOLDER,
        by: split,
      });
    const name = slo.displayName ?? slo.name;
    const lookback = exploreLookback(count.window);
    return (
      [
        ['push', count.push, 'warning'],
        ['page', count.page, 'critical'],
      ] as const
    ).map(([level, threshold, severity]) => ({
      ...blank(),
      key: ruleKey(`failure-count:${slo.name}:${level}`),
      name: `${name}: ${String(threshold)} or more bad in ${count.window} (${level})`,
      expr: `(${badCount(queries(by))} >= ${String(threshold)})`,
      for: '0s',
      severity,
      owner: indicator.owner,
      tier: String(tierOf(slo)),
      route: routeOf(severity, tierOf(slo)),
      capability: slo.service,
      covers: slo.name,
      slice_label: by ?? '',
      summary: `${String(threshold)} or more of the events ${name} is judged by were bad in the last ${count.window}. This count alerts independently of traffic volume; a healthy majority cannot hide an individual failure.`,
      runbook_url: runbookFor(slo.name),
      investigate_command: investigationCommand({
        indicator,
        lookback: count.window,
      }),
      logs_path: logsPath(lookback),
      traces_path: tracesPath(lookback),
    }));
  });
}

export function budgetSpentRules(
  docs: readonly OpenSloDoc[]
): readonly AlertRule[] {
  return metricBackedSlos(docs).flatMap((slo): AlertRule[] => {
    const indicator = metricIndicatorOf(slo);
    const target = alertedObjective(slo).target;
    if (indicator.evidence !== 'people' || target >= 1) return [];
    const by = sliceLabel(indicator);
    const window = slo.timeWindow.duration;
    const queries = windowQueries({
      indicator,
      window,
      environment: ENVIRONMENT_PLACEHOLDER,
      by,
    });
    const name = slo.displayName ?? slo.name;
    const lookback = exploreLookback(window);
    const severity = 'warning';
    return [
      {
        ...blank(),
        key: ruleKey(`budget-spent:${slo.name}`),
        name: `${name}: error budget spent over ${window}`,
        expr: `(${budgetRemainingExpression({ queries, target })} < 0)`,
        for: '0s',
        severity,
        owner: indicator.owner,
        tier: String(tierOf(slo)),
        route: routeOf(severity, tierOf(slo)),
        capability: slo.service,
        covers: slo.name,
        slice_label: by ?? '',
        summary: `More of the events ${name} is judged by were bad over the last ${window} than its target allows. This judges the whole window at any volume, so it fires even when too few people used the app for a burn rate to mean anything.`,
        runbook_url: runbookFor(slo.name),
        investigate_command: investigationCommand({
          indicator,
          lookback: window,
        }),
        logs_path: logsPath(lookback),
        traces_path: tracesPath(lookback),
      },
    ];
  });
}

const DAY_SECONDS = 86_400;

export function certificateRules(): readonly AlertRule[] {
  const metric = emittedMetric(PROBE_CERT_EXPIRY_METRIC.name);
  if (metric.series.kind !== 'gauge')
    throw new Error('observability: certificate expiry is not a gauge');
  const selector = `${metric.series.value}{${scopeClauses({
    metric,
    scope: [{ dimension: 'job', op: 'is', values: PROBE_CHECKS }],
    environment: ENVIRONMENT_PLACEHOLDER,
  }).join(',')}}`;
  return (
    [
      [14, 'warning', 'push'],
      [3, 'critical', 'page'],
    ] as const
  ).map(([days, severity, route]) => ({
    ...blank(),
    key: ruleKey(`certificate:${String(days)}d`),
    name: `A certificate people are shown expires within ${String(days)} days`,
    expr: `((min by (job)(${selector}) - time()) < bool ${String(days * DAY_SECONDS)})`,
    for: '15m',
    severity,
    owner: 'runtime',
    tier: '0',
    route,
    capability: 'runtime',
    slice_label: 'job',
    summary: `The TLS certificate Synthetic Monitoring was shown expires within ${String(days)} days. Once it expires nobody can open the app. Certificates are issued by Cloudflare for the edge hosts and by AWS for the broker; check that renewal is not blocked (DNS validation, a paused zone).`,
    runbook_url: `${REPOSITORY_URL}/libs/observability-server-ts/src/companion-alerts.ts`,
    investigate_command: 'bun obs last --window 1h --source prod',
    logs_path: logsPath('1h'),
    traces_path: tracesPath('1h'),
  }));
}
