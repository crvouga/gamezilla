import { expect, test } from 'bun:test';
import { AUTH_TABLES } from '@libs/auth-shared-ts/tables';
import { BillingApp } from '@libs/billing-server-ts/billing-app';
import { BILLING_TABLES } from '@libs/billing-shared-ts/tables';
import type { MembershipBilling } from '@pkgs/billing-root-shared-ts/membership';
import { createMembershipProviders } from '@pkgs/billing-root-shared-ts/providers';
import { registerTables } from '@pkgs/db-schema-root-shared-ts/register-tables';
import { reconcileSqliteSchema } from '@pkgs/db-schema-sqlite-shared-ts/reconcile-sqlite-schema';
import { createNoopLogger } from '@pkgs/logger-shared-ts/logger';
import { reconcileOutbox } from '@pkgs/outbox-shared-ts/reconcile';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import { SqlClientImplBunSqlite } from '@pkgs/sql-client-sqlite-root-server-ts/impl-bun-sqlite';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { syncEngineExternalEvents } from '@pkgs/sync-engine-shared-ts/tables';
import { createHarnessAdapters } from '@pkgs/uuid-shared-ts/harness-adapters';

const CONFIRMED = '2026-10-01T00:00:00.000Z';

function partiallyRefundedProvider(onRefund: () => void): MembershipBilling {
  return {
    provider: 'stub',
    startCheckout: async () => ({
      kind: 'checkout',
      customerId: 'cus_alice',
      url: 'https://pay.test',
    }),
    openPortal: async () => ({ url: 'https://pay.test' }),
    cancelMembership: async () => {},
    refundPayment: async () => {
      onRefund();
    },
    readMembership: async () => null,
    listMemberships: async () => ({ memberships: [], cursor: null }),
    readPaidCheckout: async () => null,
    readCallback: async () => ({
      kind: 'payments',
      provider: 'stub',
      customerId: 'cus_alice',
      paidAtMs: Date.parse(CONFIRMED),
    }),
    closeCheckouts: async () => null,
    readLiveMembership: async () => null,
    readPayments: async () => [
      {
        id: 'late-payment',
        paidAtMs: Date.parse(CONFIRMED),
        amountMinor: 999,
        currency: 'USD',
        refundedMinor: 399,
      },
    ],
  };
}

async function seedPendingClosure(db: SqlClient): Promise<void> {
  await db.run(
    sql`INSERT INTO billing_account_closures (id, account_id, provider, subscription_id, customer_id, confirmed_at, cancellation_status) VALUES (${'stub:sub_alice'}, ${'alice'}, ${'stub'}, ${'sub_alice'}, ${'cus_alice'}, ${CONFIRMED}, ${'pending'})`
  );
}

function appFor(
  db: SqlClient,
  provider: MembershipBilling,
  ports: ReturnType<typeof createHarnessAdapters>
) {
  return new BillingApp({
    getSqlClient: () => db,
    clock: ports.clock,
    createId: ports.createId,
    log: createNoopLogger(),
    billing: createMembershipProviders({ all: [provider], checkout: 'stub' }),
    notifyUser: async () => {},
  })
    .build()
    .onError((error, ctx) => ctx.json({ error: error.message }, 500));
}

test('a partial or pending refund does not complete withdrawal', async () => {
  // regression: deleted-payment-refund-incomplete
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
    await reconcileOutbox(db);
    const ports = createHarnessAdapters({ seed: 7 });
    await seedPendingClosure(db);
    let refunds = 0;
    const provider = partiallyRefundedProvider(() => {
      refunds++;
    });
    const app = appFor(db, provider, ports);
    const response = await app.request('/billing/callback/stub', {
      method: 'POST',
      body: '{}',
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ received: true });
    expect(
      await db.query(
        sql<{
          status: string;
          last_error: string | null;
        }>`SELECT status, last_error FROM sync_engine_external_events`
      )
    ).toEqual([
      { status: 'received', last_error: 'Payment return is still pending.' },
    ]);
    expect(refunds).toBe(1);
    expect(
      await db.query(
        sql<{
          cancellation_status: string;
        }>`SELECT cancellation_status FROM billing_account_closures WHERE id = ${'stub:sub_alice'}`
      )
    ).toEqual([{ cancellation_status: 'pending' }]);
  } finally {
    await db.disconnect();
  }
});
