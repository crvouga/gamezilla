import {
  BILLING_CALLBACKS_METRIC,
  PROVIDER_UNAVAILABLE_METRIC,
  RECONCILIATION_BACKLOG_METRIC,
  WEBHOOK_TIMELINESS_METRIC,
} from '@pkgs/observability-root-shared-ts/billing-metrics';
import {
  OUTBOX_DELIVERIES_EXHAUSTED_METRIC,
  OUTBOX_DRAIN_RUNS_METRIC,
  OUTBOX_READY_AGE_METRIC,
} from '@pkgs/observability-root-shared-ts/outbox-metrics';
import {
  EXPORT_ATTEMPTS_METRIC,
  SCHEMA_VIOLATIONS_METRIC,
} from '@pkgs/observability-root-shared-ts/pipeline-metrics';
import { logsPath, tracesPath } from './alert-links';
import type { AlertRule } from './alert-rule';
import { emittedMetric } from './emitted-metrics';
import { README_URL, REPOSITORY_URL } from './slo-alerts';
import { counterCount } from './slo-promql';

const ENVIRONMENT = '__ENVIRONMENT__';

function counter(name: string): string {
  const { series } = emittedMetric(name);
  if (series.kind !== 'counter') {
    throw new Error(`observability: ${name} is not a counter`);
  }
  return series.total;
}

const README = `${REPOSITORY_URL}/libs/observability-server-ts/README.md`;

function windowedCount(name: string, matchers: string, window: string): string {
  return counterCount({
    series: counter(name),
    clauses: [
      `deployment_environment_name="${ENVIRONMENT}"`,
      ...(matchers === '' ? [] : [matchers]),
    ],
    window,
  });
}

type PipelineAlert = Pick<
  AlertRule,
  | 'key'
  | 'name'
  | 'expr'
  | 'for'
  | 'severity'
  | 'owner'
  | 'summary'
  | 'investigate_command'
> & {
  readonly runbook_url?: string;
};

function pipelineRule(alert: PipelineAlert): AlertRule {
  return {
    key: alert.key,
    name: alert.name,
    expr: alert.expr,
    for: alert.for,
    severity: alert.severity,
    owner: alert.owner,
    slo: '',
    tier: '',
    route: alert.severity === 'critical' ? 'page' : 'push',
    capability: 'pipeline',
    covers: '',
    slice_label: '',
    summary: alert.summary,
    runbook_url: alert.runbook_url ?? README_URL,
    investigate_command: alert.investigate_command,
    logs_path: logsPath('1h'),
    traces_path: tracesPath('1h'),
    budget_spent: '',
    burn_threshold: 0,
    budget_expr: '',
  };
}

export const PIPELINE_ALERTS: readonly AlertRule[] = (
  [
    {
      key: 'outbox-ready-work-aging',
      name: 'Ready outbox work waits beyond its diagnostic budget',
      expr: `max_over_time(${gauge(OUTBOX_READY_AGE_METRIC.name)}{deployment_environment_name="${ENVIRONMENT}"}[5m]) > 1`,
      for: '2m',
      severity: 'warning',
      owner: 'sync-engine',
      summary:
        'Ready outbox candidates include all consumer classes. Inspect claim locks, transaction spans and drain health; this is not a fleet latency percentile.',
      investigate_command: 'bun obs slow --source prod --since 1h',
    },
    {
      key: 'event-export-failures',
      name: 'Reliable event exports repeatedly fail',
      expr: `${windowedCount(EXPORT_ATTEMPTS_METRIC.name, 'telemetry_outcome="failure"', '15m')} > 10`,
      for: '5m',
      severity: 'warning',
      owner: 'observability',
      summary:
        'Check OTLP credential scopes, ingestion responses and pending/exhausted telemetry outbox deliveries. Business operations are committed; preserve event identities when replaying.',
      investigate_command: 'bun obs last --errors --window 1h --source prod',
    },
    {
      key: 'schema-rejections',
      name: 'Telemetry contract violations',
      expr: `${windowedCount(SCHEMA_VIOLATIONS_METRIC.name, '', '15m')} > 0`,
      for: '5m',
      severity: 'warning',
      owner: 'observability',
      summary:
        'Compare the producing release with its registered event contracts. Investigate undeclared event names, required attributes and incompatible schema versions before replaying.',
      investigate_command: 'bun obs last --errors --window 1h --source prod',
    },
    {
      key: 'outbox-exhausted',
      name: 'Outbox deliveries exhausted their retries',
      expr: `${windowedCount(OUTBOX_DELIVERIES_EXHAUSTED_METRIC.name, '', '1h')} > 0`,
      for: '5m',
      severity: 'warning',
      owner: 'runtime',
      summary:
        'Background work gave up after its last attempt and is parked, so its effect (a notice, an erasure, a match step) has not happened. Find the consumer and error in the logs; do not edit or delete the parked rows.',
      runbook_url: `${README}#outbox-deliveries-exhausted-their-retries`,
      investigate_command: 'bun obs last --errors --window 1h --source prod',
    },
    {
      key: 'outbox-drain-failing',
      name: 'Scheduled outbox drain keeps failing',
      expr: `${windowedCount(OUTBOX_DRAIN_RUNS_METRIC.name, 'app_outcome="failure"', '15m')} >= 3`,
      for: '5m',
      severity: 'critical',
      owner: 'runtime',
      summary:
        'The scheduled drain failed at least three times in fifteen minutes while the schedule still runs, so background work and telemetry export are stalled. Check the drain error, database reachability and the latest deployment.',
      runbook_url: `${README}#scheduled-outbox-drain-keeps-failing`,
      investigate_command: 'bun obs last --errors --window 1h --source prod',
    },
    {
      key: 'billing-callbacks-refused',
      name: 'Billing webhooks are being refused',
      expr: `${windowedCount(BILLING_CALLBACKS_METRIC.name, 'app_outcome=~"unverified|failed"', '1h')} >= 3`,
      for: '5m',
      severity: 'warning',
      owner: 'billing',
      summary:
        'At least three provider webhooks in an hour failed their signature check or processing. Memberships stay correct because reconciliation rechecks the provider on its own; only the webhook shortcut is lost, so changes show at reconciliation speed. Usually the signing secret no longer matches the endpoint.',
      runbook_url: `${README}#billing-webhooks-are-being-refused`,
      investigate_command: 'bun obs last --errors --window 1h --source prod',
    },
    {
      key: 'billing-webhooks-missed',
      name: 'Billing webhooks are not arriving',
      expr: `(${windowedCount(WEBHOOK_TIMELINESS_METRIC.name, 'app_outcome="missed"', '6h')} >= 3) unless (${windowedCount(WEBHOOK_TIMELINESS_METRIC.name, 'app_outcome="first"', '6h')} > 0)`,
      for: '5m',
      severity: 'warning',
      owner: 'billing',
      summary:
        'Reconciliation found at least three provider changes in six hours that no webhook delivered, and no webhook brought a change first. The endpoint is likely missing or disabled at the provider. Memberships stay correct through reconciliation; this is a latency degradation.',
      runbook_url: `${README}#billing-webhooks-are-not-arriving`,
      investigate_command: 'bun obs last --errors --window 6h --source prod',
    },
    {
      key: 'billing-webhooks-late',
      name: 'Billing webhooks arrive after reconciliation',
      expr: `(${windowedCount(WEBHOOK_TIMELINESS_METRIC.name, 'app_outcome="late"', '6h')} >= 3) unless (${windowedCount(WEBHOOK_TIMELINESS_METRIC.name, 'app_outcome="first"', '6h')} >= ${windowedCount(WEBHOOK_TIMELINESS_METRIC.name, 'app_outcome="late"', '6h')})`,
      for: '5m',
      severity: 'warning',
      owner: 'billing',
      summary:
        'In the last six hours most provider webhooks arrived after reconciliation had already applied their change. The provider is delivering slowly; nothing is wrong locally and nothing needs repair.',
      runbook_url: `${README}#billing-webhooks-arrive-after-reconciliation`,
      investigate_command: 'bun obs last --window 6h --source prod',
    },
    {
      key: 'billing-recheck-backlog',
      name: 'Membership reconciliation backlog is growing',
      expr: `min_over_time(${gauge(RECONCILIATION_BACKLOG_METRIC.name)}{deployment_environment_name="${ENVIRONMENT}"}[15m]) > 25`,
      for: '15m',
      severity: 'warning',
      owner: 'billing',
      summary:
        'The reconciliation backlog has stayed above 25 memberships for half an hour, so rounds are not keeping up; each round retries them, and the membership objectives say whether people are kept waiting too long.',
      runbook_url: `${README}#membership-reconciliation-backlog-is-growing`,
      investigate_command: 'bun obs slow --source prod --since 1h',
    },
    {
      key: 'billing-provider-unavailable',
      name: 'The billing provider is unreachable',
      expr: `max_over_time(${gauge(PROVIDER_UNAVAILABLE_METRIC.name)}{deployment_environment_name="${ENVIRONMENT}"}[5m]) > 900`,
      for: '5m',
      severity: 'warning',
      owner: 'billing',
      summary:
        'The billing provider has not answered for more than fifteen minutes. Reconciliation keeps retrying and catches up on its own once it answers; people keep the membership the app last confirmed.',
      runbook_url: `${README}#the-billing-provider-is-unreachable`,
      investigate_command: 'bun obs last --errors --window 1h --source prod',
    },
  ] satisfies readonly PipelineAlert[]
).map(pipelineRule);

function gauge(name: string): string {
  const { series } = emittedMetric(name);
  if (series.kind !== 'gauge') throw new Error(`Expected gauge ${name}`);
  return series.value;
}
