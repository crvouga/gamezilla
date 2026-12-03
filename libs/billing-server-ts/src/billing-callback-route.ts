import { membershipSource } from '@pkgs/billing-root-shared-ts/membership-source';
import type { MembershipProviders } from '@pkgs/billing-root-shared-ts/providers';
import type { Clock } from '@pkgs/clock-shared-ts/types';
import type { Logger } from '@pkgs/logger-shared-ts/logger';
import { readableSource } from '@pkgs/notification-adapter-shared-ts/authoritative-source';
import type {
  NotificationReading,
  NotificationReceipt,
  NotificationReply,
} from '@pkgs/notification-adapter-shared-ts/notification-route';
import { defineNotificationRoute } from '@pkgs/notification-adapter-shared-ts/notification-route';
import type { BillingCallbackOutcome } from '@pkgs/observability-root-shared-ts/billing-metrics';
import { BILLING_CALLBACKS_METRIC } from '@pkgs/observability-root-shared-ts/billing-metrics';
import { createServiceRecorder } from '@pkgs/observability-root-shared-ts/experience-metrics';
import { createMetric } from '@pkgs/observability-root-shared-ts/metric-contract';
import { Hono } from 'hono';
import type {
  BillingCallbackHint,
  BillingCallbackReconciliation,
  ReconcileBillingCallback,
} from './reconcile-billing-callback';

export type BillingCallbackAdapterDeps = {
  readonly billing: MembershipProviders | null;
  readonly clock: Clock;
  readonly log: Logger;
  readonly reconcile: ReconcileBillingCallback;
};

function replyTo(outcome: BillingCallbackReconciliation): NotificationReply {
  return outcome === 'too_large'
    ? { status: 413, body: { error: 'Callback payload too large' } }
    : { status: 200, body: { received: true } };
}

function countCallback(outcome: BillingCallbackOutcome): void {
  createMetric(BILLING_CALLBACKS_METRIC)(1, { 'app.outcome': outcome });
  if (outcome !== 'unknown_provider')
    createServiceRecorder().record(
      'payment-confirmation',
      outcome !== 'failed'
    );
}

async function readBillingCallback(
  deps: BillingCallbackAdapterDeps,
  receipt: NotificationReceipt
): Promise<NotificationReading<BillingCallbackHint>> {
  if (deps.billing === null) {
    return {
      kind: 'reply',
      reply: { status: 503, body: { error: 'Billing is not configured' } },
    };
  }
  const provider = deps.billing.byId.get(receipt.params['provider'] ?? '');
  if (provider === undefined) {
    countCallback('unknown_provider');
    return {
      kind: 'reply',
      reply: { status: 404, body: { error: 'Unknown billing provider' } },
    };
  }
  const callback = {
    headers: receipt.request.headers,
    rawBody: receipt.rawBody,
  };
  const readAtMs = deps.clock.now();
  const change = await provider.readCallback(callback);
  if (change.kind === 'unverified') {
    deps.log.warn('billing callback: signature verification failed', {
      provider: provider.provider,
    });
    countCallback('unverified');
    return {
      kind: 'reply',
      reply: { status: 400, body: { error: 'Invalid callback signature' } },
    };
  }
  if (change.kind === 'ignored') {
    return { kind: 'reply', reply: { status: 200, body: { received: true } } };
  }
  if (change.provider !== provider.provider) {
    throw new Error(
      `billing callback: ${provider.provider} reported a ${change.provider} change`
    );
  }
  return { kind: 'hint', hint: { provider, callback, change, readAtMs } };
}

export class BillingCallbackRoutes {
  constructor(private readonly deps: BillingCallbackAdapterDeps) {}

  build(): Hono {
    const deps = {
      ...this.deps,
      log: this.deps.log.child({ route: 'billing:callback' }),
    };
    return new Hono().post(
      '/billing/callback/:provider',
      defineNotificationRoute({
        name: 'billing provider callback',
        source: readableSource(membershipSource(deps.billing)),
        read: (receipt) => readBillingCallback(deps, receipt),
        reconcile: deps.reconcile,
        reply: replyTo,
        observe: (observation) => {
          if (observation.kind === 'failed') countCallback('failed');
          else if (observation.status === 200) countCallback('accepted');
        },
      })
    );
  }
}
