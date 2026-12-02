import { describe, expect, it } from 'bun:test';
import { billingCustomerLinkProvider } from '@libs/auth-shared-ts/external-account-providers';
import { BillingPortalRoutes } from '@libs/billing-server-ts/billing-portal-route';
import type { BillingRouteDeps } from '@libs/billing-shared-ts/billing-route-deps';
import type {
  CallbackResult,
  MembershipBilling,
  OpenPortalInput,
  ReadCallbackInput,
  StartCheckoutInput,
  StartCheckoutResult,
} from '@pkgs/billing-root-shared-ts/membership';
import { createMembershipProviders } from '@pkgs/billing-root-shared-ts/providers';
import { createNoopLogger } from '@pkgs/logger-shared-ts/logger';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import { externalAccountSql } from './external-account-sql';

const NOW = 1_700_000_000_000;

class StubBilling implements MembershipBilling {
  cancelMembership(): Promise<void> {
    return Promise.reject(new Error('cancellation is outside this fixture'));
  }
  async closeCheckouts(): Promise<null> {
    return null;
  }
  async readLiveMembership(): Promise<null> {
    return null;
  }

  readPayments() {
    return Promise.resolve([]);
  }
  refundPayment(): Promise<void> {
    return Promise.reject(new Error('refund is outside this fixture'));
  }
  readonly provider = 'stub';
  constructor(private readonly url: string) {}

  startCheckout(_input: StartCheckoutInput): Promise<StartCheckoutResult> {
    return Promise.resolve({
      kind: 'checkout',
      customerId: 'cus_new',
      url: 'https://pay.test',
    });
  }

  openPortal(_input: OpenPortalInput): Promise<{ readonly url: string }> {
    return Promise.resolve({ url: this.url });
  }

  readMembership(): Promise<null> {
    return Promise.resolve(null);
  }

  async listMemberships() {
    return { memberships: [], cursor: null };
  }

  readPaidCheckout(): Promise<null> {
    return Promise.resolve(null);
  }

  readCallback(_input: ReadCallbackInput): Promise<CallbackResult> {
    return Promise.resolve({ kind: 'unverified' });
  }
}

function fakeSql(externalId: string | null): SqlClient {
  return externalAccountSql(
    externalId === null
      ? []
      : [
          {
            userId: 'acc_1',
            provider: billingCustomerLinkProvider('stub'),
            externalId,
          },
        ],
    () => ({ changes: 0, lastInsertRowid: 0 })
  );
}

function providersOf(adapter: MembershipBilling) {
  return createMembershipProviders({
    all: [adapter],
    checkout: adapter.provider,
  });
}

function deps(
  externalId: string | null,
  url: string | null = 'https://billing.test/portal/cus_1',
  overrides: Partial<Omit<BillingRouteDeps, 'billing'>> & {
    readonly billing?: MembershipBilling | null;
  } = {}
): BillingRouteDeps {
  const { billing: adapter, ...rest } = overrides;
  return {
    getSqlClient: () => fakeSql(externalId),
    requireAuth: () =>
      Promise.resolve({ accountId: 'acc_1', deviceId: 'dev_1' }),
    createId: () => 'id-1',
    clock: { now: () => NOW },
    log: createNoopLogger(),
    notifyUser: () => Promise.resolve(),
    ...rest,
    billing:
      adapter === null
        ? null
        : providersOf(adapter ?? new StubBilling(url ?? '')),
  };
}

const PORTAL_BODY = { returnUrl: 'https://example.com/return' };

describe('BillingPortalRoutes', () => {
  it('returns 503 when billing is not configured', async () => {
    const app = new BillingPortalRoutes(
      deps('cus_1', null, { billing: null })
    ).build();
    const res = await app.request('/billing/portal', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(PORTAL_BODY),
    });
    expect(res.status).toBe(503);
  });

  it('returns the portal url for a linked customer', async () => {
    const app = new BillingPortalRoutes(deps('cus_1')).build();
    const res = await app.request('/billing/portal', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(PORTAL_BODY),
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      url: 'https://billing.test/portal/cus_1',
    });
  });

  it('returns 404 when the account has no billing customer', async () => {
    const app = new BillingPortalRoutes(deps(null)).build();
    const res = await app.request('/billing/portal', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(PORTAL_BODY),
    });
    expect(res.status).toBe(404);
  });

  it('returns 502 when the provider hands back no url', async () => {
    const app = new BillingPortalRoutes(deps('cus_1', null)).build();
    const res = await app.request('/billing/portal', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(PORTAL_BODY),
    });
    expect(res.status).toBe(502);
  });
});
