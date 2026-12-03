import { technicalName } from '@libs/product-identity-shared-ts/technical-names';
import {
  RECONCILIATION_OLDEST_AGE_METRIC,
  RECONCILIATION_ROUNDS_METRIC,
  RECONCILIATION_SCAN_AGE_METRIC,
} from '@pkgs/observability-root-shared-ts/billing-metrics';
import {
  OUTBOX_DRAIN_RUNS_METRIC,
  OUTBOX_READY_AGE_METRIC,
} from '@pkgs/observability-root-shared-ts/outbox-metrics';
import type { OpenSloDoc } from '@pkgs/openslo-shared-ts/model';
import { ENVIRONMENT_PLACEHOLDER, logsPath, tracesPath } from './alert-links';
import type { AlertRule } from './alert-rule';
import { ruleKey } from './alert-rule';
import { emittedMetric, labelOf } from './emitted-metrics';
import {
  metricBackedSlos,
  metricIndicatorOf,
  REPOSITORY_URL,
  routeOf,
} from './slo-alerts';
import type { Matcher, MetricIndicator } from './slo-indicators';
import { metricIndicators } from './slo-indicators';
import { scopeClauses } from './slo-promql';
import {
  RESTORE_DRILL_CHECK,
  SYNTHETIC_CHECK_DIMENSION,
  SYNTHETIC_CHECK_METRIC,
} from './synthetic-checks';
import {
  PROBE_DURATION_METRIC,
  PROBE_SUCCESS_METRIC,
} from './synthetic-monitoring';

const SEEN_WITHIN = '3d';

const RUNBOOK = `${REPOSITORY_URL}/libs/observability-server-ts/README.md#the-teams-evidence-has-gone-quiet`;

export type EvidenceSource = {
  readonly key: string;
  readonly what: string;
  readonly metric: string;
  readonly alsoWrites: readonly string[];
  readonly scope: readonly Matcher[];
  readonly sliceBy: string | null;
  readonly seenWithin?: string;
  readonly push: string;
  readonly page: string;
  readonly owner: string;
  readonly firstLook: string;
  readonly investigate: string;
};

const job = (values: readonly string[]): readonly Matcher[] => [
  { dimension: 'job', op: 'is', values },
];

export const EVIDENCE_SOURCES: readonly EvidenceSource[] = [
  {
    key: 'health-checks',
    what: "The Health workflow's checks of every live feature",
    metric: SYNTHETIC_CHECK_METRIC.name,
    alsoWrites: [],
    scope: [
      {
        dimension: SYNTHETIC_CHECK_DIMENSION,
        op: 'is-not',
        values: [RESTORE_DRILL_CHECK],
      },
    ],
    sliceBy: SYNTHETIC_CHECK_DIMENSION,
    push: '26h',
    page: '50h',
    owner: 'runtime',
    firstLook:
      "the Health workflow's latest runs on main (`gh run list --workflow health.yml --branch main`): an Actions budget, a disabled schedule, a run that never reached its record step",
    investigate: 'bun obs last --window 2d --source prod',
  },
  {
    key: 'restore-drills',
    what: "The Infra workflow's twice-weekly drill that brings the latest copy of the data back",
    metric: SYNTHETIC_CHECK_METRIC.name,
    alsoWrites: [],
    scope: [
      {
        dimension: SYNTHETIC_CHECK_DIMENSION,
        op: 'is',
        values: [RESTORE_DRILL_CHECK],
      },
    ],
    sliceBy: null,
    seenWithin: '14d',
    push: '5d',
    page: '8d',
    owner: 'runtime',
    firstLook:
      "the Infra workflow's latest `infra-restore-drill` runs on main (`gh run list --workflow infra.yml --branch main`): a disabled schedule, a PlanetScale token without restore access, or a drill that never reached its record step",
    investigate: 'bun obs last --window 8d --source prod',
  },
  {
    key: 'opening-probes',
    what: "Synthetic Monitoring's minute checks of the app shell and API",
    metric: PROBE_SUCCESS_METRIC.name,
    alsoWrites: [PROBE_DURATION_METRIC.name],
    scope: job(['app-shell', 'api-ready']),
    sliceBy: 'job',
    push: '10m',
    page: '20m',
    owner: 'runtime',
    firstLook:
      'the checks in Grafana Synthetic Monitoring (removed, disabled, or the probe location down) and the latest foundation apply',
    investigate: 'bun obs last --window 1h --source prod',
  },
  {
    key: 'broker-probe',
    what: "Synthetic Monitoring's ten-minute check of the live-updates broker",
    metric: PROBE_SUCCESS_METRIC.name,
    alsoWrites: [],
    scope: job(['broker']),
    sliceBy: null,
    push: '40m',
    page: '90m',
    owner: 'runtime',
    firstLook:
      'the broker check in Grafana Synthetic Monitoring and the latest foundation apply',
    investigate: 'bun obs last --window 2h --source prod',
  },
  {
    key: 'background-drain',
    what: "The server's scheduled background work (the outbox drain, every minute)",
    metric: OUTBOX_DRAIN_RUNS_METRIC.name,
    alsoWrites: [OUTBOX_READY_AGE_METRIC.name],
    scope: [],
    sliceBy: null,
    push: '10m',
    page: '20m',
    owner: 'runtime',
    firstLook:
      "the Worker's cron trigger and its recent invocations in Cloudflare, then whether telemetry export works at all (OBSERVABILITY_ENABLED, the collector token)",
    investigate: `bun obs platform --service ${technicalName(['prod'])} --window 1h`,
  },
  {
    key: 'membership-rechecks',
    what: "The server's rounds that recheck memberships against the payment provider",
    metric: RECONCILIATION_ROUNDS_METRIC.name,
    alsoWrites: [
      RECONCILIATION_OLDEST_AGE_METRIC.name,
      RECONCILIATION_SCAN_AGE_METRIC.name,
    ],
    scope: [],
    sliceBy: null,
    push: '30m',
    page: '2h',
    owner: 'billing',
    firstLook:
      "the Worker's cron trigger, then the `billing reconciliation` logs: with no rounds, a membership the payment provider changed is only reflected if its webhook arrives",
    investigate: 'bun obs last --errors --window 2h --source prod',
  },
];

function selectorOf(source: EvidenceSource): string {
  const metric = emittedMetric(source.metric);
  const name =
    metric.series.kind === 'counter'
      ? metric.series.total
      : metric.series.kind === 'gauge'
        ? metric.series.value
        : metric.series.count;
  const clauses = scopeClauses({
    metric,
    scope: source.scope,
    environment: ENVIRONMENT_PLACEHOLDER,
  });
  return `${name}{${clauses.join(',')}}`;
}

export function quietExpression(
  source: EvidenceSource,
  window: string
): string {
  const picked = selectorOf(source);
  const nothing = `absent_over_time(${picked}[${window}])`;
  if (source.sliceBy === null) return nothing;
  const by = labelOf(source.sliceBy);
  const seen = (range: string) =>
    `count by (${by})(count_over_time(${picked}[${range}]))`;
  return `((${seen(source.seenWithin ?? SEEN_WITHIN)} unless ${seen(window)}) or ${nothing})`;
}

export function sourceCovers(
  source: EvidenceSource,
  indicator: MetricIndicator
): boolean {
  if (![source.metric, ...source.alsoWrites].includes(indicator.metric))
    return false;
  return source.scope.every((limit) => {
    const wanted = indicator.scope.find(
      (m) => m.dimension === limit.dimension && m.op === 'is'
    );
    if (wanted === undefined) return false;
    return limit.op === 'is'
      ? wanted.values.every((value) => limit.values.includes(value))
      : wanted.values.every((value) => !limit.values.includes(value));
  });
}

export function freshnessIssues(): readonly string[] {
  const issues: string[] = [];
  for (const indicator of metricIndicators()) {
    const covered = EVIDENCE_SOURCES.some((source) =>
      sourceCovers(source, indicator)
    );
    if (indicator.evidence === 'schedule' && !covered) {
      issues.push(
        `${indicator.sli}: its evidence is scheduled but no source in EVIDENCE_SOURCES (libs/observability-server-ts/src/evidence-freshness.ts) alerts when it stops`
      );
    }
    if (indicator.evidence === 'people' && covered) {
      issues.push(
        `${indicator.sli}: its evidence comes from people, whose silence is expected, yet an evidence source watches it for silence`
      );
    }
  }
  return issues;
}

export function evidenceFreshnessRules(
  docs: readonly OpenSloDoc[]
): readonly AlertRule[] {
  return EVIDENCE_SOURCES.flatMap((source): AlertRule[] => {
    const covers = metricBackedSlos(docs)
      .filter((slo) => sourceCovers(source, metricIndicatorOf(slo)))
      .map((slo) => slo.name);
    return (
      [
        [source.push, 'warning'],
        [source.page, 'critical'],
      ] as const
    ).map(([window, severity]) => ({
      key: ruleKey(`evidence-quiet:${source.key}:${severity}`),
      name: `Evidence quiet for ${window}: ${source.what}`,
      expr: quietExpression(source, window),
      for: '2m',
      severity,
      owner: source.owner,
      slo: '',
      tier: '0',
      route: routeOf(severity, 0),
      capability: 'evidence',
      covers: covers.join(','),
      slice_label: source.sliceBy === null ? '' : labelOf(source.sliceBy),
      summary: `${source.what}: nothing reported in production for ${window}, so ${covers.length === 0 ? 'the objectives they feed are' : `${covers.join(', ')} are`} no longer judged: the app may be failing with no alert. Check ${source.firstLook}.`,
      runbook_url: RUNBOOK,
      investigate_command: source.investigate,
      logs_path: logsPath('1h'),
      traces_path: tracesPath('1h'),
      budget_spent: '',
      burn_threshold: 0,
      budget_expr: '',
      production_only: true,
    }));
  });
}
