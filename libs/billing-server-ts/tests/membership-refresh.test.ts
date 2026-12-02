import { expect, test } from 'bun:test';
import { AUTH_TABLES } from '@libs/auth-shared-ts/tables';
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

const ACCOUNT = '11111111-1111-4111-8111-111111111110';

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

type Reading = MembershipChange | null | 'down';

function provider(reading: Reading, asked: string[]): MembershipBilling {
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
    readMembership: async () => (reading === 'down' ? null : reading),
    listMemberships: async () => ({ memberships: [], cursor: null }),
    readPaidCheckout: async () => null,
    closeCheckouts: async () => null,
    readPayments: async () => [],
    readLiveMembership: async (customerId) => {
      asked.push(customerId);
      if (reading === 'down') throw new Error('provider down');
      return reading;
    },
  };
}

async function open(args: { reading: Reading; linked: boolean }) {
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
  const ports = createHarnessAdapters({ seed: 10 });
  const asked: string[] = [];
  const notified: string[] = [];
  if (args.linked) {
    await db.transaction((tx) =>
      new CustomerLinks(tx).link({
        accountId: ACCOUNT,
        provider: 'stub',
        customerId: 'cus_paid',
        now: () => ports.clock.now(),
        createId: ports.createId,
      })
    );
  }
  const billing = provider(args.reading, asked);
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
  return { db, refresh, asked, notified };
}

async function statusOf(db: SqlClient): Promise<string | null> {
  const rows = await db.query<{ status: string }>(
    sql`SELECT status FROM billing_subscriptions WHERE account_id = ${ACCOUNT}`
  );
  return rows[0]?.status ?? null;
}

test('a membership the provider never announced is found when the app asks', async () => {
  // regression: billing-subscribed-shows-free
  const { db, refresh, asked, notified } = await open({
    reading: TRIALING,
    linked: true,
  });
  try {
    expect(await statusOf(db)).toBeNull();
    const response = await refresh();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ confirmed: true });
    expect(asked).toEqual(['cus_paid']);
    expect(await statusOf(db)).toBe('trialing');
    expect(notified).toEqual([ACCOUNT]);
  } finally {
    await db.disconnect();
  }
});

test('asking again after the membership is known changes nothing', async () => {
  const { db, refresh } = await open({ reading: TRIALING, linked: true });
  try {
    await refresh();
    const again = await refresh();
    expect(await again.json()).toEqual({ confirmed: true });
    const rows = await db.query<{ id: string }>(
      sql`SELECT id FROM billing_subscriptions WHERE account_id = ${ACCOUNT}`
    );
    expect(rows).toHaveLength(1);
  } finally {
    await db.disconnect();
  }
});

test('a person the provider has no live membership for stays without one', async () => {
  const { db, refresh } = await open({ reading: null, linked: true });
  try {
    const response = await refresh();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ confirmed: false });
    expect(await statusOf(db)).toBeNull();
  } finally {
    await db.disconnect();
  }
});

test('a person who never reached checkout costs the provider nothing', async () => {
  const { db, refresh, asked } = await open({
    reading: TRIALING,
    linked: false,
  });
  try {
    const response = await refresh();
    expect(await response.json()).toEqual({ confirmed: false });
    expect(asked).toEqual([]);
    expect(await statusOf(db)).toBeNull();
  } finally {
    await db.disconnect();
  }
});

test('a provider that cannot be reached is reported so the app can ask again', async () => {
  const { db, refresh } = await open({ reading: 'down', linked: true });
  try {
    const response = await refresh();
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({
      code: 'provider_unavailable',
    });
    expect(await statusOf(db)).toBeNull();
  } finally {
    await db.disconnect();
  }
});

test('a membership that belongs to another customer is never taken', async () => {
  const { db, refresh } = await open({
    reading: { ...TRIALING, customerId: 'cus_someone_else' },
    linked: true,
  });
  try {
    const response = await refresh();
    expect(await response.json()).toEqual({ confirmed: false });
    expect(await statusOf(db)).toBeNull();
  } finally {
    await db.disconnect();
  }
});
