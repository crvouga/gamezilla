import type { MetricContract } from './metric-contract';

export const BILLING_CALLBACK_OUTCOMES = [
  'accepted',
  'unverified',
  'unknown_provider',
  'failed',
] as const;
export type BillingCallbackOutcome = (typeof BILLING_CALLBACK_OUTCOMES)[number];

export const BILLING_CALLBACKS_METRIC: MetricContract = {
  name: 'billing.callbacks',
  description: 'Billing provider callbacks, by outcome',
  type: 'counter',
  unit: '{callback}',
  dimensions: { 'app.outcome': BILLING_CALLBACK_OUTCOMES },
  environmentScoped: true,
};

export const RECONCILIATION_ROUND_OUTCOMES = [
  'success',
  'failure',
  'provider_unavailable',
] as const;
export type ReconciliationRoundOutcome =
  (typeof RECONCILIATION_ROUND_OUTCOMES)[number];

export const RECONCILIATION_BACKLOG_METRIC: MetricContract = {
  name: 'billing.reconciliation.backlog',
  description:
    'Memberships whose provider state is known or suspected to differ from the local projection, waiting for reconciliation',
  type: 'gauge',
  unit: '{item}',
  dimensions: {},
  environmentScoped: true,
};

export const RECONCILIATION_OLDEST_AGE_METRIC: MetricContract = {
  name: 'billing.reconciliation.oldest.age',
  description:
    'Age of the oldest provider change not yet reflected locally; 0 when nothing waits',
  type: 'gauge',
  unit: 's',
  dimensions: {},
  environmentScoped: true,
};

export const RECONCILIATION_SCAN_AGE_METRIC: MetricContract = {
  name: 'billing.reconciliation.scan.age',
  description:
    'Time since the last full discovery scan of the provider completed successfully',
  type: 'gauge',
  unit: 's',
  dimensions: {},
  environmentScoped: true,
};

export const RECONCILIATION_ROUNDS_METRIC: MetricContract = {
  name: 'billing.reconciliation.rounds',
  description:
    'Reconciliation rounds against the provider, by whether they completed, failed, or found the provider unavailable',
  type: 'counter',
  unit: '{round}',
  dimensions: { 'app.outcome': RECONCILIATION_ROUND_OUTCOMES },
  environmentScoped: true,
};

export const PROVIDER_UNAVAILABLE_METRIC: MetricContract = {
  name: 'billing.provider.unavailable',
  description:
    'How long the billing provider has been continuously unreachable; 0 while it answers',
  type: 'gauge',
  unit: 's',
  dimensions: {},
  environmentScoped: true,
};

export const WEBHOOK_TIMELINESS_OUTCOMES = ['first', 'late', 'missed'] as const;
export type WebhookTimeliness = (typeof WEBHOOK_TIMELINESS_OUTCOMES)[number];

export const WEBHOOK_TIMELINESS_METRIC: MetricContract = {
  name: 'billing.webhook.timeliness',
  description:
    'Provider changes by how their webhook compared with reconciliation: first to change local state, late after reconciliation already had it, or missed entirely',
  type: 'counter',
  unit: '{change}',
  dimensions: { 'app.outcome': WEBHOOK_TIMELINESS_OUTCOMES },
  environmentScoped: true,
};
