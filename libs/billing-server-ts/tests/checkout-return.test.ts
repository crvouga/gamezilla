import { expect, test } from 'bun:test';
import { AUTH_TABLES } from '@libs/auth-shared-ts/tables';
import { BillingApp } from '@libs/billing-server-ts/billing-app';
import { BILLING_TABLES } from '@libs/billing-shared-ts/tables';
import type {
  MembershipBilling,
  MembershipChange,
  PaidCheckout,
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

const ACCOUNT = '11111111-1111-4111-8111-111111111109';

const PAID: MembershipChange = {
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

function provider(
  paid: PaidCheckout | null,
  throws = false
): MembershipBilling {
  return {
    provider: 'stub',
    startCheckout: async () => ({
      kind: 'checkout',
      customerId: 'cus_paid',
      url: 'https://pay.test',
    }),
    openPortal: async () => ({ url: 'https://pay.test' }),
    cancelMembership: async () => {},
    refundPayment: async () => {},
    readCallback: async () => ({ kind: 'ignored' }),
    readMembership: async () => (paid === null ? null : paid.change),
    listLiveMemberships: async () => ({ memberships: [], cursor: null }),
    readPaidCheckout: async () => {
      if (throws) throw new Error('provider down');
      return paid;
    },
    closeCheckouts: async () => null,
    readLiveMembership: async () => null,
    readPayments: async () => [],
  };
}

async function open(billing: MembershipBilling) {
  const db = SqlClientImplBunSqlite.open(':memory:');
  await db.connect();
  await reconcileSqliteSchema(
    db,
    registerTables([...AUTH_TABLES, ...BILLING_TABLES, ...OUTBOX_TABLES])
  );
  const ports = createHarnessAdapters({ seed: 9 });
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
    notifyUser: async () => {},
  }).build();
  const post = () =>
    app.request('/billing/checkout/return', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ sessionId: 'cs_paid' }),
    });
  return { db, post };
}

async function statusOf(db: SqlClient): Promise<string | null> {
  const rows = await db.query<{ status: string }>(
    sql`SELECT status FROM billing_subscriptions WHERE account_id = ${ACCOUNT}`
  );
  return rows[0]?.status ?? null;
}

test('a paid checkout return projects the membership before the webhook', async () => {
  // regression: billing-paid-return-waits-for-webhook
  const { db, post } = await open(
    provider({ accountId: ACCOUNT, change: PAID })
  );
  try {
    const response = await post();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ confirmed: true });
    expect(await statusOf(db)).toBe('trialing');
  } finally {
    await db.disconnect();
  }
});

test('an unpaid checkout return leaves the account without a membership', async () => {
  const { db, post } = await open(provider(null));
  try {
    const response = await post();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ confirmed: false });
    expect(await statusOf(db)).toBeNull();
  } finally {
    await db.disconnect();
  }
});

test('a checkout that belongs to another account is refused', async () => {
  const { db, post } = await open(
    provider({ accountId: 'someone-else', change: PAID })
  );
  try {
    const response = await post();
    expect(response.status).toBe(409);
    expect(await statusOf(db)).toBeNull();
  } finally {
    await db.disconnect();
  }
});

test('a provider that cannot be reached leaves the membership unwritten', async () => {
  const { db, post } = await open(provider(null, true));
  try {
    const response = await post();
    expect(response.status).toBe(503);
    expect(await statusOf(db)).toBeNull();
  } finally {
    await db.disconnect();
  }
});
