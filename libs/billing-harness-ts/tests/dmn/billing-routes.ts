import type { ApiRequestAsyncStore } from '@libs/app-root-shared-ts/request-scope';
import { apiRequestAsyncLocalStorage } from '@libs/app-root-shared-ts/request-scope';
import { AuthClaimAttr } from '@libs/auth-shared-ts/auth-context';
import { billingCustomerLinkProvider } from '@libs/auth-shared-ts/external-account-providers';
import { ExternalAccountRepository } from '@libs/auth-shared-ts/external-account-repository';
import type { SessionAuth } from '@libs/auth-shared-ts/session-middleware';
import { AUTH_TABLES } from '@libs/auth-shared-ts/tables';
import { UnauthorizedError } from '@libs/auth-shared-ts/unauthorized-error';
import { createBillingSubApp } from '@libs/billing-server-ts/sub-server';
import { BILLING_TABLES } from '@libs/billing-shared-ts/tables';
import { paymentsOfferedOf } from '@libs/permissions-shared-ts/people';
import type {
  ServerCase,
  ServerOperation,
} from '@libs/permissions-shared-ts/server';
import { OperationRefused } from '@libs/permissions-shared-ts/server';
import type { MembershipBilling } from '@pkgs/billing-root-shared-ts/membership';
import type { MembershipProviders } from '@pkgs/billing-root-shared-ts/providers';
import { createMembershipProviders } from '@pkgs/billing-root-shared-ts/providers';
import { OUTBOX_TABLES } from '@pkgs/outbox-shared-ts/tables';
import { Hono } from 'hono';

export const BILLING_ROUTE_TABLES = [
  ...BILLING_TABLES,
  ...AUTH_TABLES,
  ...OUTBOX_TABLES,
];

const PROVIDER = 'conformance';

const REFUSED = new Set([401, 404, 409, 503]);

const stubProvider: MembershipBilling = {
  provider: PROVIDER,
  cancelMembership: () =>
    Promise.reject(new Error('cancellation is outside this fixture')),
  closeCheckouts: async () => null,
  readLiveMembership: async () => null,
  readPayments: () => Promise.resolve([]),
  refundPayment: () =>
    Promise.reject(new Error('refund is outside this fixture')),
  startCheckout: (input) =>
    Promise.resolve({
      kind: 'checkout',
      customerId: input.customerId ?? 'customer-new',
      url: 'https://pay.test/checkout',
    }),
  openPortal: () => Promise.resolve({ url: 'https://pay.test/portal' }),
  readCallback: () => Promise.resolve({ kind: 'ignored' }),
  readMembership: () => Promise.resolve(null),
  listLiveMemberships: async () => ({ memberships: [], cursor: null }),
  readPaidCheckout: () => Promise.resolve(null),
};

function providersFor(c: ServerCase): MembershipProviders | null {
  return paymentsOfferedOf(c.input)
    ? createMembershipProviders({ all: [stubProvider], checkout: PROVIDER })
    : null;
}

function sessionFor(c: ServerCase): SessionAuth {
  const claims = {
    ...AuthClaimAttr.deviceId(c.env.deviceId),
    ...AuthClaimAttr.accountId(c.env.accountId ?? c.env.actorId),
    ...AuthClaimAttr.myId(c.env.actorId),
    ...AuthClaimAttr.isAnon(c.env.isAnon),
  };
  return {
    resolveAuthContext: () => Promise.resolve(claims),
  } as unknown as SessionAuth;
}

function requestStore(c: ServerCase): ApiRequestAsyncStore {
  return {
    sqlClient: c.db,
    sessionAuth: sessionFor(c),
    clock: { now: () => c.nowMs },
    createId: c.env.createId,
  } as unknown as ApiRequestAsyncStore;
}

function billingApp(c: ServerCase): Hono {
  return new Hono()
    .route(
      '/',
      createBillingSubApp(providersFor(c), () => c.nowMs, c.env.createId)
    )
    .onError((error, context) => {
      if (error instanceof UnauthorizedError) {
        return context.json({ error: error.message }, 401);
      }
      throw error;
    });
}

function postRoute(path: string): ServerOperation {
  return async (c) => {
    const response = await apiRequestAsyncLocalStorage.run(
      requestStore(c),
      () =>
        billingApp(c).request(path, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ returnUrl: 'https://app.test/more/billing' }),
        })
    );
    if (response.ok) return;
    if (REFUSED.has(response.status)) {
      throw new OperationRefused(`${path} answered ${String(response.status)}`);
    }
    throw new Error(`${path} failed with ${String(response.status)}`);
  };
}

export const subscribe = postRoute('/billing/checkout');

export const openBillingPortal = postRoute('/billing/portal');

export async function seedBillingCustomer(c: ServerCase): Promise<void> {
  if (c.env.isAnon || c.env.accountId === null) return;
  await new ExternalAccountRepository(c.db).insertExternalAccountOrGet({
    userId: c.env.accountId,
    provider: billingCustomerLinkProvider(PROVIDER),
    externalId: 'customer-existing',
    now: () => c.nowMs,
    createId: c.env.createId,
  });
}
