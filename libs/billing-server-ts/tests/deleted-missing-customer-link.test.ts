import { expect, test } from 'bun:test';
import { AUTH_TABLES } from '@libs/auth-shared-ts/tables';
import { registerBillingPrivacyConsumers } from '@libs/billing-server-ts/account-privacy-consumers';
import {
  BILLING_PRIVACY,
  closeAccountMembership,
} from '@libs/billing-shared-ts/account-privacy';
import { BILLING_TABLES } from '@libs/billing-shared-ts/tables';
import type { MembershipBilling } from '@pkgs/billing-root-shared-ts/membership';
import { createMembershipProviders } from '@pkgs/billing-root-shared-ts/providers';
import { registerTables } from '@pkgs/db-schema-root-shared-ts/register-tables';
import { reconcileSqliteSchema } from '@pkgs/db-schema-sqlite-shared-ts/reconcile-sqlite-schema';
import { OutboxConsumerRegistry } from '@pkgs/outbox-shared-ts/define-consumer';
import { reconcileOutbox } from '@pkgs/outbox-shared-ts/reconcile';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import { SqlClientImplBunSqlite } from '@pkgs/sql-client-sqlite-root-server-ts/impl-bun-sqlite';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { createHarnessAdapters } from '@pkgs/uuid-shared-ts/harness-adapters';

function provider(canceled: string[]): MembershipBilling {
  return {
    provider: 'stub',
    startCheckout: async () => ({
      kind: 'checkout',
      customerId: 'cus_x',
      url: 'https://pay.test',
    }),
    openPortal: async () => ({ url: 'https://pay.test' }),
    cancelMembership: async (id) => {
      canceled.push(id);
    },
    refundPayment: async () => {},
    readCallback: async () => ({ kind: 'ignored' }),
    readMembership: async () => null,
    listMemberships: async () => ({ memberships: [], cursor: null }),
    readPaidCheckout: async () => null,
    closeCheckouts: async () => null,
    readLiveMembership: async () => null,
    readPayments: async () => [],
  };
}

function withdrawalEnv(ports: ReturnType<typeof createHarnessAdapters>) {
  const now = () => new Date(ports.clock.now());
  return {
    actorId: 'alice',
    accountId: 'alice',
    deviceId: 'phone',
    isAnon: false,
    now,
    serverNow: now,
    createId: ports.createId,
  };
}

async function seedAliceSubscription(db: SqlClient): Promise<void> {
  await db.run(
    sql`INSERT INTO billing_subscriptions (id, account_id, provider, provider_subscription_id, price_key, status, current_period_end, cancel_at_period_end, credit_cents) VALUES (${'stub:sub_alice'}, ${'alice'}, ${'stub'}, ${'sub_alice'}, ${'monthly'}, ${'active'}, ${'2026-11-01T00:00:00.000Z'}, ${0}, ${250})`
  );
}

async function closeEventPayload(db: SqlClient): Promise<unknown> {
  const events = await db.query(
    sql<{
      payload: unknown;
    }>`SELECT payload FROM outbox_events WHERE type = ${closeAccountMembership.type}`
  );
  expect(events).toHaveLength(1);
  const raw = events[0]?.payload;
  return typeof raw === 'string' ? JSON.parse(raw) : raw;
}

test('a membership without its customer link never blocks account deletion', async () => {
  // regression: deletion-blocked-by-missing-customer-link
  const db = SqlClientImplBunSqlite.open(':memory:');
  await db.connect();
  try {
    await reconcileSqliteSchema(
      db,
      registerTables([...AUTH_TABLES, ...BILLING_TABLES])
    );
    await reconcileOutbox(db);
    const ports = createHarnessAdapters({ seed: 11 });
    await seedAliceSubscription(db);
    await db.transaction((tx) =>
      BILLING_PRIVACY.withdraw({ tx, env: withdrawalEnv(ports) })
    );
    expect(
      await db.query(
        sql<{
          customer_id: string | null;
          cancellation_status: string;
        }>`SELECT customer_id, cancellation_status FROM billing_account_closures WHERE account_id = ${'alice'}`
      )
    ).toEqual([{ customer_id: null, cancellation_status: 'pending' }]);

    const canceled: string[] = [];
    const registry = new OutboxConsumerRegistry();
    registerBillingPrivacyConsumers(
      registry,
      createMembershipProviders({ all: [provider(canceled)], checkout: 'stub' })
    );
    const close = registry.get('billing-close-deleted-membership');
    const payload = await closeEventPayload(db);
    expect(closeAccountMembership.validatePayload(payload)).toBe(true);
    expect(payload).toMatchObject({
      subscriptionId: 'sub_alice',
      customerId: null,
    });
    await expect(
      db.transaction((tx) =>
        Promise.resolve(
          close?.handler(
            { tx, clock: ports.clock, createId: ports.createId },
            payload
          )
        )
      )
    ).rejects.toThrow('cancellation is still pending');
    expect(canceled).toEqual(['sub_alice']);
    expect(
      await db.query(
        sql<{
          cancellation_status: string;
        }>`SELECT cancellation_status FROM billing_account_closures WHERE account_id = ${'alice'}`
      )
    ).toEqual([{ cancellation_status: 'pending' }]);
  } finally {
    await db.disconnect();
  }
});
