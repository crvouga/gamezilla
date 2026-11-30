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
