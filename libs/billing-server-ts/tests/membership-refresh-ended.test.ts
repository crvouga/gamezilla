import { expect, test } from 'bun:test';
import { AUTH_TABLES } from '@libs/auth-shared-ts/tables';
import { applyMembershipChange } from '@libs/billing-server-ts/apply-membership-change';
import { BillingApp } from '@libs/billing-server-ts/billing-app';
import { CustomerLinks } from '@libs/billing-shared-ts/customer-links';
import { BILLING_TABLES } from '@libs/billing-shared-ts/tables';
import type {
  MembershipBilling,
  MembershipChange,
} from '@pkgs/billing-root-shared-ts/membership';
import { createMembershipProviders } from '@pkgs/billing-root-shared-ts/providers';
import { registerTables } from '@pkgs/db-schema-root-shared-ts/register-tables';
import { reconcileSqliteSchema } from '@pkgs/db-schema-sqlite-shared-ts/reconcile-sqlite-schema';
import { createNoopLogger } from '@pkgs/logger-shared-ts/logger';
import { OUTBOX_TABLES } from '@pkgs/outbox-shared-ts/tables';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import { SqlClientImplBunSqlite } from '@pkgs/sql-client-sqlite-root-server-ts/impl-bun-sqlite';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { createHarnessAdapters } from '@pkgs/uuid-shared-ts/harness-adapters';
import { clientConfigFixture } from './client-config-fixture';

const ACCOUNT = '11111111-1111-4111-8111-111111111120';

const TRIALING: MembershipChange = {
  provider: 'stub',
  customerId: 'cus_paid',
  subscriptionId: 'sub_paid',
  offerPriceKey: 'subscription_monthly',
  membership: {
    status: 'trialing',
    periodEndMs: 1_700_000_000_000,
    endsAtPeriodEnd: false,
  },
};

const ENDED: MembershipChange = {
  ...TRIALING,
  membership: { ...TRIALING.membership, status: 'ended' },
};

function provider(current: () => MembershipChange): MembershipBilling {
  return {
    provider: 'stub',
    startCheckout: () => Promise.reject(new Error('unused')),
    openPortal: () => Promise.reject(new Error('unused')),
    cancelMembership: async () => {},
    refundPayment: async () => {},
    readCallback: async () => ({ kind: 'ignored' }),
    readMembership: async () => current(),
    listMemberships: async () => ({ memberships: [], cursor: null }),
    readPaidCheckout: async () => null,
    closeCheckouts: async () => null,
    readPayments: async () => [],
    readLiveMembership: async () => null,
  };
}

async function open(current: () => MembershipChange) {
  const db = SqlClientImplBunSqlite.open(':memory:');
  await db.connect();
  await reconcileSqliteSchema(
    db,
    registerTables([
      ...AUTH_TABLES,
      ...BILLING_TABLES,
      ...OUTBOX_TABLES,
      clientConfigFixture,
    ])
  );
  const ports = createHarnessAdapters({ seed: 20 });
  await db.transaction((tx) =>
    new CustomerLinks(tx).link({
      accountId: ACCOUNT,
      provider: 'stub',
      customerId: 'cus_paid',
      now: () => ports.clock.now(),
      createId: ports.createId,
    })
  );
  await applyMembershipChange({
    sql: db,
    clock: ports.clock,
    accountId: ACCOUNT,
    change: TRIALING,
    readAtMs: ports.clock.now(),
  });
  const billing = provider(current);
  const notified: string[] = [];
  const app = new BillingApp({
    getSqlClient: () => db,
    clock: ports.clock,
    createId: ports.createId,
    requireAuth: async () => ({ accountId: ACCOUNT, deviceId: 'unused' }),
    log: createNoopLogger(),
    billing: createMembershipProviders({
      all: [billing],
      checkout: billing.provider,
    }),
    notifyUser: async (accountId) => {
      notified.push(accountId);
    },
  }).build();
  const refresh = () =>
    app.request('/billing/membership/refresh', { method: 'POST' });
  return { db, refresh, notified };
}

async function statusOf(db: SqlClient): Promise<string | null> {
  const rows = await db.query<{ status: string }>(
    sql`SELECT status FROM billing_subscriptions WHERE account_id = ${ACCOUNT}`
  );
  return rows[0]?.status ?? null;
}

test('a membership the provider ended without telling anyone ends when the app asks', async () => {
  // regression: billing-refresh-keeps-ended-membership
  const { db, refresh, notified } = await open(() => ENDED);
  try {
    const response = await refresh();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ confirmed: false });
    expect(await statusOf(db)).toBe('ended');
    expect(notified).toEqual([ACCOUNT]);
  } finally {
    await db.disconnect();
  }
});

test('a known membership the provider cannot confirm is left as it was', async () => {
  const { db, refresh, notified } = await open(() => {
    throw new Error('provider down');
  });
  try {
    const response = await refresh();
    expect(response.status).toBe(503);
    expect(await statusOf(db)).toBe('trialing');
    expect(notified).toEqual([]);
  } finally {
    await db.disconnect();
  }
});
