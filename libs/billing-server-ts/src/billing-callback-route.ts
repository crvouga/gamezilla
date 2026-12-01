import type { BillingRouteDeps } from '@libs/billing-shared-ts/billing-route-deps';
import { billingNotConfigured } from '@libs/billing-shared-ts/billing-route-deps';
import { CustomerLinks } from '@libs/billing-shared-ts/customer-links';
import { schedulePaymentAccessCheck } from '@libs/billing-shared-ts/payment-access';
import { recordPaymentEvidence } from '@libs/billing-shared-ts/payment-evidence';
import type {
  CallbackResult,
  MembershipBilling,
} from '@pkgs/billing-root-shared-ts/membership';
import type { Logger } from '@pkgs/logger-shared-ts/logger';
import type { BillingCallbackOutcome } from '@pkgs/observability-root-shared-ts/billing-metrics';
import { BILLING_CALLBACKS_METRIC } from '@pkgs/observability-root-shared-ts/billing-metrics';
import { createServiceRecorder } from '@pkgs/observability-root-shared-ts/experience-metrics';
import { createMetric } from '@pkgs/observability-root-shared-ts/metric-contract';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import type { Context } from 'hono';
import { Hono } from 'hono';
import { transactWith } from './apply-membership-change';
import {
  notifyReconciled,
  reconcileMembershipChange,
} from './reconcile-membership-change';
import { countWebhookTimeliness } from './reconciliation-metrics';
import { settleClosedCustomer } from './settle-deleted-payments';
import { webhookTimeliness } from './webhook-timeliness';

function countCallback(outcome: BillingCallbackOutcome): void {
  createMetric(BILLING_CALLBACKS_METRIC)(1, { 'app.outcome': outcome });
  if (outcome !== 'unknown_provider')
    createServiceRecorder().record(
      'payment-confirmation',
      outcome !== 'failed'
    );
}

function settleIfClosed(
  sql: SqlClient,
  deps: BillingRouteDeps & { readonly provider: MembershipBilling },
  customerId: string
): Promise<boolean> {
  return sql.transaction((tx) =>
    settleClosedCustomer(tx, {
      provider: deps.provider,
      customerId,
      nowMs: deps.clock.now(),
    })
  );
}

async function handleBillingCallback(
  c: Context,
  deps: BillingRouteDeps & { readonly provider: MembershipBilling },
  log: Logger
): Promise<Response> {
  const { provider } = deps;
  const callback = {
    headers: c.req.raw.headers,
    rawBody: await c.req.text(),
  };
  const result = await provider.readCallback(callback);
  if (result.kind === 'unverified') {
    log.warn('billing callback: signature verification failed', {
      provider: provider.provider,
    });
    countCallback('unverified');
    return c.json({ error: 'Invalid callback signature' }, 400);
  }
  if (result.kind === 'ignored') {
    return c.json({ received: true }, 200);
  }
  if (result.kind === 'membership') {
    const sql = deps.getSqlClient();
    const timeliness = await webhookTimeliness(sql, result);
    const reconciliation = await reconcileMembershipChange({
      transact: transactWith(sql),
      clock: deps.clock,
      createId: deps.createId,
      provider,
      change: result,
      read: async () => {
        const current = await provider.readCallback(callback);
        return current.kind === 'membership' ? current : null;
      },
      accountHint: null,
    });
    if (reconciliation.kind === 'unowned')
      log.warn('billing callback: no account is linked to the customer', {
        provider: provider.provider,
        kind: result.kind,
      });
    if (reconciliation.kind === 'projected') countWebhookTimeliness(timeliness);
    await notifyReconciled(deps.notifyUser, reconciliation);
    return c.json({ received: true }, 200);
  }
  return await handlePaymentsCallback(c, { ...deps, log }, result);
}

async function handlePaymentsCallback(
  c: Context,
  deps: BillingRouteDeps & {
    readonly provider: MembershipBilling;
    readonly log: Logger;
  },
  result: Extract<CallbackResult, { kind: 'payments' }>
): Promise<Response> {
  const { provider } = deps;
  if (result.provider !== provider.provider) {
    throw new Error(
      `billing callback: ${provider.provider} reported a ${result.provider} change`
    );
  }
  const sql = deps.getSqlClient();
  const accountId = await new CustomerLinks(sql).accountOf(
    result.provider,
    result.customerId
  );
  if (await settleIfClosed(sql, deps, result.customerId))
    return c.json({ received: true }, 200);
  if (accountId === null) {
    deps.log.warn('billing callback: no account is linked to the customer', {
      provider: provider.provider,
      kind: result.kind,
    });
    return c.json({ received: true }, 200);
  }
  const payments = await provider.readPayments(result.customerId);
  if (await settleIfClosed(sql, deps, result.customerId))
    return c.json({ received: true }, 200);
  await sql.transaction(async (tx) => {
    const nowMs = deps.clock.now();
    await recordPaymentEvidence(tx, accountId, provider.provider, {
      payments,
      nowMs,
    });
    await schedulePaymentAccessCheck(tx, {
      provider: provider.provider,
      customerId: result.customerId,
      accountId,
      paidAtMs: result.paidAtMs,
      nowMs,
    });
  });
  return c.json({ received: true }, 200);
}

export class BillingCallbackRoutes {
  private readonly log: Logger;

  constructor(private readonly deps: BillingRouteDeps) {
    this.log = deps.log.child({ route: 'billing:callback' });
  }

  build(): Hono {
    const deps = this.deps;
    const log = this.log;
    return new Hono().post('/billing/callback/:provider', async (c) => {
      if (deps.billing === null) return billingNotConfigured(c);
      const provider = deps.billing.byId.get(c.req.param('provider'));
      if (provider === undefined) {
        countCallback('unknown_provider');
        return c.json({ error: 'Unknown billing provider' }, 404);
      }
      let response: Response;
      try {
        response = await handleBillingCallback(c, { ...deps, provider }, log);
      } catch (error: unknown) {
        countCallback('failed');
        throw error;
      }
      if (response.ok) countCallback('accepted');
      return response;
    });
  }
}
