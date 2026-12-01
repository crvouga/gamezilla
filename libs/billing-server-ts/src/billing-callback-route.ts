import type { BillingRouteDeps } from '@libs/billing-shared-ts/billing-route-deps';
import { billingNotConfigured } from '@libs/billing-shared-ts/billing-route-deps';
import type { MembershipBilling } from '@pkgs/billing-root-shared-ts/membership';
import type { Logger } from '@pkgs/logger-shared-ts/logger';
import type { BillingCallbackOutcome } from '@pkgs/observability-root-shared-ts/billing-metrics';
import { BILLING_CALLBACKS_METRIC } from '@pkgs/observability-root-shared-ts/billing-metrics';
import { createServiceRecorder } from '@pkgs/observability-root-shared-ts/experience-metrics';
import { createMetric } from '@pkgs/observability-root-shared-ts/metric-contract';
import {
  processExternalEvents,
  recordExternalEvent,
} from '@pkgs/sync-engine-server-ts/external-events';
import { sha256Hex } from '@pkgs/sync-engine-shared-ts/canonical';
import type { Context } from 'hono';
import { Hono } from 'hono';
import { billingEventHandler } from './billing-event-handler';

export const BILLING_EVENT_SOURCE_PREFIX = 'billing:';

function countCallback(outcome: BillingCallbackOutcome): void {
  createMetric(BILLING_CALLBACKS_METRIC)(1, { 'app.outcome': outcome });
  if (outcome !== 'unknown_provider')
    createServiceRecorder().record(
      'payment-confirmation',
      outcome !== 'failed'
    );
}

async function acceptCallback(
  c: Context,
  deps: BillingRouteDeps & { readonly provider: MembershipBilling },
  log: Logger
): Promise<Response> {
  const { provider } = deps;
  const rawBody = await c.req.text();
  const result = await provider.readCallback({
    headers: c.req.raw.headers,
    rawBody,
  });
  if (result.kind === 'unverified') {
    log.warn('billing callback: signature verification failed', {
      provider: provider.provider,
    });
    countCallback('unverified');
    return c.json({ error: 'Invalid callback signature' }, 400);
  }
  if (result.kind === 'ignored') return c.json({ received: true }, 200);
  const source = `${BILLING_EVENT_SOURCE_PREFIX}${provider.provider}`;
  const eventDeps = {
    db: deps.getSqlClient(),
    now: () => deps.clock.now(),
    createId: deps.createId,
  };
  const recorded = await recordExternalEvent(eventDeps, {
    source,
    eventId: sha256Hex(rawBody),
    orderKey: null,
    payload: JSON.stringify(result),
  });
  if (recorded === 'too_large')
    return c.json({ error: 'Callback payload too large' }, 413);
  await processExternalEvents(eventDeps, source, billingEventHandler(deps));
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
        response = await acceptCallback(c, { ...deps, provider }, log);
      } catch (error: unknown) {
        countCallback('failed');
        throw error;
      }
      if (response.ok) countCallback('accepted');
      return response;
    });
  }
}
