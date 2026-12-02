import { defineTable } from '@pkgs/db-schema-root-shared-ts/define-table';

export const billingSubscriptions = defineTable({
  domain: 'billing',
  name: 'billing_subscriptions',
  columns: {
    account_id: 'text',
    provider: 'text',
    provider_subscription_id: 'text',
    price_key: 'text',
    status: 'text',
    current_period_end: 'timestamp',
    cancel_at_period_end: 'boolean',
    canceled_at: 'timestamp',
    credit_cents: 'integer',
    confirmed_at: 'timestamp',
    read_at: 'timestamp',
  },
  indexes: ['account_id'],
  uniqueIndexes: [['provider', 'provider_subscription_id']],
});

export const billingAccountClosures = defineTable({
  domain: 'billing',
  name: 'billing_account_closures',
  columns: {
    account_id: 'text',
    provider: 'text',
    subscription_id: 'text',
    customer_id: 'text',
    confirmed_at: 'timestamp',
    cancellation_status: 'text',
    payments_checked_at: 'timestamp',
  },
  uniqueIndexes: [['provider', 'subscription_id']],
  indexes: ['account_id'],
});

export const billingPaymentEvidence = defineTable({
  domain: 'billing',
  name: 'billing_payment_evidence',
  columns: {
    account_id: 'text',
    provider: 'text',
    payment_id: 'text',
    paid_at: 'timestamp',
    amount_minor: 'integer',
    currency: 'text',
    refunded_minor: 'integer',
    erase_by: 'timestamp',
    legal_purpose: 'text',
    legal_end_condition: 'text',
  },
  uniqueIndexes: [['provider', 'payment_id']],
  indexes: ['erase_by'],
});

export const billingCancellationFeedback = defineTable({
  domain: 'billing',
  name: 'billing_cancellation_feedback',
  columns: {
    account_id: 'text',
    subscription_id: 'text',
    reason: 'text',
    comment: 'text',
  },
  indexes: ['account_id'],
  uniqueIndexes: [['subscription_id']],
});

export const billingReconciliationProgress = defineTable({
  domain: 'billing',
  name: 'billing_reconciliation_progress',
  columns: {
    provider: 'text',
    cursor: 'text',
    generation: 'integer',
    scan_started_at: 'timestamp',
    last_full_scan_at: 'timestamp',
    retry_at: 'timestamp',
    failures: 'integer',
    unavailable_since: 'timestamp',
  },
  uniqueIndexes: [['provider']],
});

export const BILLING_TABLES = [
  billingCancellationFeedback,
  billingSubscriptions,
  billingAccountClosures,
  billingPaymentEvidence,
  billingReconciliationProgress,
] as const;
