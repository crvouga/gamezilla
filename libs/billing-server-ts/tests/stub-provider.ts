import type { MembershipBilling } from '@pkgs/billing-root-shared-ts/membership';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import sql from '@pkgs/sql-root-shared-ts/sql';

export function stubProvider(
  overrides: Partial<MembershipBilling> = {}
): MembershipBilling {
  return {
    provider: 'stub',
    startCheckout: async (input) => ({
      kind: 'checkout',
      customerId: input.customerId ?? 'cus_new',
      url: 'https://pay.test/cs_1',
    }),
    openPortal: async () => ({ url: 'https://pay.test/portal' }),
    cancelMembership: async () => {},
    refundPayment: async () => {},
    readCallback: async () => ({ kind: 'ignored' }),
    readMembership: async () => null,
    listMemberships: async () => ({ memberships: [], cursor: null }),
    readPaidCheckout: async () => null,
    closeCheckouts: async () => null,
    readLiveMembership: async () => null,
    readPayments: async () => [],
    ...overrides,
  };
}

export async function linkCustomer(
  db: SqlClient,
  provider: string,
  customerId: string,
  accountId = 'acc_1'
): Promise<void> {
  await db.run(
    sql`INSERT INTO auth_external_accounts (id, user_id, provider, external_id) VALUES (${`billing:${provider}:${customerId}`}, ${accountId}, ${`billing:${provider}`}, ${customerId})`
  );
}

export async function membershipStatuses(
  db: SqlClient,
  accountId = 'acc_1'
): Promise<readonly string[]> {
  const rows = await db.query(
    sql<{
      status: string;
    }>`SELECT status FROM billing_subscriptions WHERE account_id = ${accountId}`
  );
  return rows.map((row) => row.status);
}
