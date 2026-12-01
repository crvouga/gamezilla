import { notifyUserChannels } from '@libs/app-root-server-ts/notify-user-channels';
import { apiRequestAsyncLocalStorage } from '@libs/app-root-shared-ts/request-scope';
import { appAuth } from '@libs/auth-shared-ts/auth-context';
import { BILLING_TELEMETRY } from '@libs/billing-shared-ts/telemetry';
import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import { requirePermission } from '@libs/permissions-shared-ts/require-permission';
import { defineSubServer } from '@libs/sub-shared-ts/server';
import { assert } from '@pkgs/assert-root-shared-ts/singleton';
import type { MembershipProviders } from '@pkgs/billing-root-shared-ts/providers';
import { createLogger } from '@pkgs/logger-shared-ts/logger';
import type { CreateId } from '@pkgs/uuid-shared-ts/create-id';
import { registerBillingPrivacyConsumers } from './account-privacy-consumers';
import { BillingApp } from './billing-app';
import { registerCheckoutSettlement } from './checkout-settlement-consumer';
import { registerMembershipDiscovery } from './membership-discovery-consumer';
import { registerMembershipRecheck } from './membership-recheck-consumer';
import { registerPaymentAccessCheck } from './payment-access-consumer';

export function createBillingSubApp(
  billing: MembershipProviders | null,
  now: () => number,
  createId: CreateId
) {
  const clock = { now };
  const getSqlClient = () => {
    const s = apiRequestAsyncLocalStorage.getStore();
    assert.defined(s, 'billing: request store missing');
    return s.sqlClient;
  };
  const notifyUser = (
    accountId: string,
    label: string,
    tables: readonly string[]
  ) => notifyUserChannels([accountId], label, { tables });
  return new BillingApp({
    getSqlClient,
    billing,
    requireAuth: async (_sql, req) => {
      const s = apiRequestAsyncLocalStorage.getStore();
      assert.defined(s, 'billing auth: request store missing');
      const ctx = await s.sessionAuth.resolveAuthContext(s.sqlClient, req);
      const auth = appAuth(ctx);
      await requirePermission({
        db: s.sqlClient,
        auth,
        permission: PERMISSION.billingManage,
        nowMs: now(),
      });
      assert.defined(auth, 'billing auth: auth missing');
      assert.defined(auth.accountId, 'billing auth: account missing');
      return { accountId: auth.accountId, deviceId: auth.deviceId };
    },
    createId,
    clock,
    log: createLogger({ name: 'billing', now }),
    notifyUser,
  }).build();
}

export function createBillingServer(billing: MembershipProviders | null) {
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
    routes: (ctx) =>
      createBillingSubApp(billing, () => ctx.clock.now(), ctx.createId),
  });
}
