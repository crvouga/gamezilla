import { PRODUCT } from '@libs/product-identity-shared-ts/product-identity';
import type {
  AlertBundle,
  BurnTier,
} from '@pkgs/openslo-shared-ts/alert-policy';
import {
  alertedObjective,
  STANDARD_BURN_TIERS,
  standardAlerts,
} from '@pkgs/openslo-shared-ts/alert-policy';
import { maxBurnRate } from '@pkgs/openslo-shared-ts/burn-rate';
import type {
  AlertNotificationTarget,
  OpenSloDoc,
  Slo,
} from '@pkgs/openslo-shared-ts/model';
import type { AlertingBinding } from '@pkgs/openslo-shared-ts/registry';
import { parseDuration } from '@pkgs/openslo-shared-ts/window';
import type { MetricIndicator } from './slo-indicators';
import { indicatorFor } from './slo-indicators';

export const REPOSITORY_URL = `https://github.com/${PRODUCT.external.sourceRepository}/blob/main`;

export const README_URL = `${REPOSITORY_URL}/libs/observability-server-ts/README.md#service-level-objectives`;

export const RUNBOOK_URL = `${REPOSITORY_URL}/docs/SLO_RUNBOOK.md`;

export function runbookFor(sloName: string): string {
  return `${RUNBOOK_URL}#${sloName}`;
}

const LONGEST_INVESTIGATION = '3d';

export const TIER_LABEL = 'tier';

export const TIERS = [0, 1, 2] as const;
export type Tier = (typeof TIERS)[number];

export function tierOf(slo: Slo): Tier {
  const [only, ...rest] = slo.labels[TIER_LABEL] ?? [];
  const tier = TIERS.find((candidate) => String(candidate) === only);
  if (tier === undefined || rest.length > 0) {
    throw new Error(
      `observability: SLO ${slo.name} needs exactly one ${TIER_LABEL} label of ${TIERS.join(', ')}`
    );
  }
  return tier;
}

export const ROUTES = ['page', 'push'] as const;
export type Route = (typeof ROUTES)[number];

export function routeOf(severity: 'critical' | 'warning', tier: Tier): Route {
  if (severity === 'critical') return tier <= 1 ? 'page' : 'push';
  return 'push';
}

export const SPARSE_BURN_TIERS: readonly BurnTier[] = [
  {
    name: 'fast-burn',
    severity: 'page',
    factor: 10,
    longWindow: '12h',
    shortWindow: '4h',
    summary:
      'is failing its checks from outside often enough to end its error budget within a day',
  },
  {
    name: 'budget-drift',
    severity: 'ticket',
    factor: 1,
    longWindow: '3d',
    shortWindow: '12h',
    summary: 'is spending its error budget faster than the window renews it',
  },
];

export const TEN_MINUTELY_BURN_TIERS: readonly BurnTier[] = [
  {
    name: 'fast-burn',
    severity: 'page',
    factor: 14.4,
    longWindow: '3h',
    shortWindow: '30m',
    summary: 'is spending its error budget at a rate that ends it within hours',
  },
  {
    name: 'budget-drift',
    severity: 'ticket',
    factor: 1,
    longWindow: '3d',
    shortWindow: '6h',
    summary: 'is spending its error budget faster than the window renews it',
  },
];

const TIERS_BY_CADENCE = {
  standard: STANDARD_BURN_TIERS,
  'ten-minutely': TEN_MINUTELY_BURN_TIERS,
  sparse: SPARSE_BURN_TIERS,
} as const;

const REACHABLE_SHARE = 0.75;

export function tiersFor(slo: Slo): readonly BurnTier[] {
  if (alertedObjective(slo).target === 1) return [];
  const indicator = metricIndicatorOf(slo);
  const base = TIERS_BY_CADENCE[indicator.cadence];
  const weekly =
    indicator.cadence === 'standard' && slo.timeWindow.duration === '7d';
  const factors: Readonly<Record<string, number>> = {
    'fast-burn': 3.36,
    'slow-burn': 1.4,
    'daily-burn': 0.7,
    'budget-drift': 1,
  };
  const ceiling =
    Math.floor(
      maxBurnRate(alertedObjective(slo).target) * REACHABLE_SHARE * 10
    ) / 10;
  return base.map((tier) => ({
    ...tier,
    factor: Math.min(
      weekly ? (factors[tier.name] ?? tier.factor) : tier.factor,
      ceiling
    ),
  }));
}

const HEALTH_JOB: AlertNotificationTarget = {
  name: 'health-job-failure',
  displayName: null,
  description:
    'The hourly Health run fails its objectives job, and GitHub notifies the people watching the repository. Works with no dashboard service.',
  target: 'github-actions',
};

const ROUTE_TARGETS: Readonly<Record<Route, AlertNotificationTarget>> = {
  page: {
    name: 'grafana-irm-page',
    displayName: null,
    description:
      'Grafana raises the alert into Grafana IRM, whose paging chain notifies the person on call with their important notification rules.',
    target: 'grafana-irm',
  },
  push: {
    name: 'grafana-irm-push',
    displayName: null,
    description:
      'Grafana raises the alert into Grafana IRM, whose push chain notifies the person on call with their default notification rules and never pages.',
    target: 'grafana-irm',
  },
};

export const ALERT_TARGETS: readonly AlertNotificationTarget[] = [
  HEALTH_JOB,
  ...ROUTES.map((route) => ROUTE_TARGETS[route]),
];

export function grafanaSeverity(severity: string): 'critical' | 'warning' {
  return severity === 'page' ? 'critical' : 'warning';
}

export function investigationCommand(input: {
  readonly indicator: MetricIndicator;
  readonly lookback: string;
  readonly environment?: string;
}): string {
  const asked = parseDuration(input.lookback) ?? 0;
  const longest = parseDuration(LONGEST_INVESTIGATION) ?? 0;
  const since = asked > longest ? LONGEST_INVESTIGATION : input.lookback;
  const env =
    input.environment === undefined ? '' : ` --env ${input.environment}`;
  return `bun obs ${input.indicator.investigate} --since ${since} --source prod${env}`;
}

export function metricIndicatorOf(slo: Slo): MetricIndicator {
  const indicator = indicatorFor(slo.indicator);
  if (indicator === undefined) {
    throw new Error(
      `observability: SLO ${slo.name} has no metric indicator in the catalog (SLI ${slo.indicator})`
    );
  }
  return indicator;
}

export function alertingBinding(
  options: { readonly environment?: string } = {}
): AlertingBinding {
  return {
    minimumEventsPerHour: (slo) => metricIndicatorOf(slo).minimumEventsPerHour,
    tiers: tiersFor,
    respond: ({ slo, lookbackWindow }) => {
      const indicator = metricIndicatorOf(slo);
      return {
        owner: indicator.owner,
        runbook: runbookFor(slo.name),
        command: investigationCommand({
          indicator,
          lookback: lookbackWindow,
          ...(options.environment === undefined
            ? {}
            : { environment: options.environment }),
        }),
      };
    },
  };
}

export function metricBackedSlos(docs: readonly OpenSloDoc[]): readonly Slo[] {
  return docs
    .flatMap((doc) => doc.slos)
    .filter((slo) => indicatorFor(slo.indicator) !== undefined);
}

export function sloAlerts(slo: Slo): AlertBundle {
  const tiers = tiersFor(slo);
  const tier = tierOf(slo);
  const bundle = standardAlerts({ slo, targets: ALERT_TARGETS, tiers });
  return {
    ...bundle,
    policies: bundle.policies.map((policy) => {
      const severity =
        bundle.conditions.find((c) => c.name === policy.conditions[0])
          ?.severity ?? 'ticket';
      const route = routeOf(grafanaSeverity(severity), tier);
      return {
        ...policy,
        notificationTargets: [HEALTH_JOB.name, ROUTE_TARGETS[route].name],
        labels: { ...policy.labels, tier: [String(tier)], route: [route] },
      };
    }),
  };
}

export function sloAlertBundle(docs: readonly OpenSloDoc[]): AlertBundle {
  const bundles = metricBackedSlos(docs).map(sloAlerts);
  return {
    conditions: bundles.flatMap((b) => b.conditions),
    policies: bundles.flatMap((b) => b.policies),
    targets: ALERT_TARGETS,
  };
}
