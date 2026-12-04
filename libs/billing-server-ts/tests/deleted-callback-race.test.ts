import { expect, test } from 'bun:test';
import { AUTH_TABLES } from '@libs/auth-shared-ts/tables';
import { BillingApp } from '@libs/billing-server-ts/billing-app';
import { BILLING_TABLES } from '@libs/billing-shared-ts/tables';
import type { MembershipBilling } from '@pkgs/billing-root-shared-ts/membership';
import { createMembershipProviders } from '@pkgs/billing-root-shared-ts/providers';
import { registerTables } from '@pkgs/db-schema-root-shared-ts/register-tables';
import { reconcileSqliteSchema } from '@pkgs/db-schema-sqlite-shared-ts/reconcile-sqlite-schema';
import { createNoopLogger } from '@pkgs/logger-shared-ts/logger';
import { SqlClientImplBunSqlite } from '@pkgs/sql-client-sqlite-root-server-ts/impl-bun-sqlite';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { syncEngineExternalEvents } from '@pkgs/sync-engine-shared-ts/tables';
import { createHarnessAdapters } from '@pkgs/uuid-shared-ts/harness-adapters';
import { interleaveFirstTransaction } from './interleave-first-transaction';

const ACCOUNT = '11111111-1111-4111-8111-111111111106';
const CONFIRMED = '2026-10-01T00:00:00.000Z';

function lateSubscriptionProvider(): MembershipBilling {
  return {
    provider: 'stub',
    startCheckout: async () => ({
      kind: 'checkout',
      customerId: 'cus_alice',
      url: 'https://pay.test',
    }),
    openPortal: async () => ({ url: 'https://pay.test' }),
    cancelMembership: async () => {},
    refundPayment: async () => {},
    readMembership: async () => null,
    listMemberships: async () => ({ memberships: [], cursor: null }),
    readPaidCheckout: async () => null,
    readCallback: async () => ({
      kind: 'membership',
      provider: 'stub',
      customerId: 'cus_alice',
      subscriptionId: 'sub_late',
      offerPriceKey: null,
      membership: {
        status: 'active',
        periodEndMs: null,
        endsAtPeriodEnd: false,
      },
    }),
    closeCheckouts: async () => null,
    readLiveMembership: async () => null,
    readPayments: async () => [],
  };
}

test('deletion committed after a callback reads the account prevents revival', async () => {
  // regression: deleted-membership-callback-race
  const db = SqlClientImplBunSqlite.open(':memory:');
  await db.connect();
  try {
    await reconcileSqliteSchema(
      db,
      registerTables([
        ...AUTH_TABLES,
        ...BILLING_TABLES,
        syncEngineExternalEvents,
      ])
    );
    const ports = createHarnessAdapters({ seed: 6 });
    await db.run(
      sql`INSERT INTO auth_external_accounts (id, user_id, provider, external_id) VALUES (${'customer-link'}, ${ACCOUNT}, ${'billing:stub'}, ${'cus_alice'})`
    );
    const interleaved = interleaveFirstTransaction(db, async () => {
      await db.run(
        sql`INSERT INTO billing_account_closures (id, account_id, provider, subscription_id, customer_id, confirmed_at, cancellation_status) VALUES (${'stub:sub_original'}, ${ACCOUNT}, ${'stub'}, ${'sub_original'}, ${'cus_alice'}, ${CONFIRMED}, ${'complete'})`
      );
    });
    const notified: string[] = [];
    const app = new BillingApp({
      getSqlClient: () => interleaved.db,
      clock: ports.clock,
      createId: ports.createId,
      log: createNoopLogger(),
      billing: createMembershipProviders({
        all: [lateSubscriptionProvider()],
        checkout: 'stub',
      }),
      notifyUser: async (id) => {
        notified.push(id);
      },
    }).build();
    const response = await app.request('/billing/callback/stub', {
      method: 'POST',
      body: '{}',
    });
    expect(response.status).toBe(200);
    expect(interleaved.fired()).toBe(true);
    expect(
      await db.query(
        sql<{
          id: string;
        }>`SELECT id FROM billing_subscriptions WHERE account_id = ${ACCOUNT} AND deleted_at IS NULL`
      )
    ).toEqual([]);
    expect(notified).toEqual([]);
  } finally {
    await db.disconnect();
  }
});
