import { notifyUserChannels } from '@libs/app-root-server-ts/notify-user-channels';
import type { ExternalReadsAccess } from '@libs/app-root-server-ts/server-hosts';
import { apiRequestAsyncLocalStorage } from '@libs/app-root-shared-ts/request-scope';
import { BILLING_EXTERNAL_SOURCE } from '@libs/billing-shared-ts/billing-summary-query';
import { BILLING_TELEMETRY } from '@libs/billing-shared-ts/telemetry';
import { defineSubServer } from '@libs/sub-shared-ts/server';
import { assert } from '@pkgs/assert-root-shared-ts/singleton';
import type { MembershipProviders } from '@pkgs/billing-root-shared-ts/providers';
import { createLogger } from '@pkgs/logger-shared-ts/logger';
import type { CreateId } from '@pkgs/uuid-shared-ts/create-id';
import { registerBillingPrivacyConsumers } from './account-privacy-consumers';
import { BillingApp } from './billing-app';
import {
  BILLING_EVENT_SOURCE_PREFIX,
  billingEventHandler,
} from './billing-event-handler';
import type { BillingServices } from './billing-execution';
import { billingExecutors } from './billing-executors';
import { billingLiveReadKey } from './billing-reads';
import { billingSummaryRunner } from './billing-summary-runner';
import { registerCheckoutSettlement } from './checkout-settlement-consumer';
import { registerMembershipDiscovery } from './membership-discovery-consumer';
import { registerMembershipRecheck } from './membership-recheck-consumer';
import { registerPaymentAccessCheck } from './payment-access-consumer';

function billingServices(
  billing: MembershipProviders | null,
  externalReads: ExternalReadsAccess
): BillingServices {
  return {
    billing,
    notifier: (sql, now) => async (accountId, label, tables) => {
      for (const provider of billing?.byId.keys() ?? [])
        externalReads()?.invalidate(billingLiveReadKey(provider, accountId));
      await notifyUserChannels([accountId], label, {
        tables: tables.includes('billing_subscriptions')
          ? [...tables, BILLING_EXTERNAL_SOURCE]
          : tables,
        sql,
        now,
      });
    },
  };
}

export function createBillingSubApp(
  billing: MembershipProviders | null,
  now: () => number,
  createId: CreateId,
  externalReads: ExternalReadsAccess
) {
  const getSqlClient = () => {
    const s = apiRequestAsyncLocalStorage.getStore();
    assert.defined(s, 'billing: request store missing');
    return s.sqlClient;
  };
  const notifier = billingServices(billing, externalReads).notifier;
  return new BillingApp({
    getSqlClient,
    billing,
    createId,
    clock: { now },
    log: createLogger({ name: 'billing', now }),
    notifyUser: (accountId, label, tables) =>
      notifier(getSqlClient(), now)(accountId, label, tables),
  }).build();
}

export function createBillingServer(
  billing: MembershipProviders | null,
  externalReads: ExternalReadsAccess = () => null
) {
  const services = billingServices(billing, externalReads);
  return defineSubServer({
    telemetryEvents: BILLING_TELEMETRY,
    name: 'billing',
    registerOutbox: (registry) => {
      registerBillingPrivacyConsumers(registry, billing);
      registerMembershipRecheck(registry, billing);
      registerMembershipDiscovery(registry, billing);
      registerCheckoutSettlement(registry, billing);
      registerPaymentAccessCheck(registry);
    },
    queryRunners: [billingSummaryRunner(() => billing)],
    mutationExecutors: billingExecutors(services),
    externalEventHandlers: [
      {
        prefix: BILLING_EVENT_SOURCE_PREFIX,
        handler: (ctx) => {
          const now = ctx.now;
          return billingEventHandler({
            getSqlClient: () => ctx.sql,
            billing,
            createId: ctx.createId,
            clock: { now },
            log: createLogger({ name: 'billing', now }),
            notifyUser: services.notifier(ctx.sql, now),
          });
        },
      },
    ],
    routes: (ctx) =>
      createBillingSubApp(
        billing,
        () => ctx.clock.now(),
        ctx.createId,
        externalReads
      ),
  });
}
