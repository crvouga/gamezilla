import type { SqlTx } from '@pkgs/sql-client-root-shared-ts/interface';
import sql from '@pkgs/sql-root-shared-ts/sql';

import { governingRow } from './governing-row';

export type StoredMembership = {
  readonly provider: string;
  readonly status: string | null;
  readonly current_period_end: string | null;
};

export class MembershipRepository {
  constructor(private readonly tx: SqlTx) {}

  async governing(accountId: string): Promise<StoredMembership | null> {
    const rows = await this.tx.query(sql<StoredMembership>`
      SELECT provider, status, current_period_end
      FROM billing_subscriptions
      WHERE account_id = ${accountId}
        AND deleted_at IS NULL
      ORDER BY updated_at DESC
      LIMIT 50
    `);
    return governingRow(rows);
  }

  async unendedSubscriptionIds(
    accountId: string,
    provider: string
  ): Promise<readonly string[]> {
    const rows = await this.tx.query(sql<{
      readonly provider_subscription_id: string;
    }>`
      SELECT provider_subscription_id
      FROM billing_subscriptions
      WHERE account_id = ${accountId}
        AND provider = ${provider}
        AND status <> ${'ended'}
        AND deleted_at IS NULL
      ORDER BY provider_subscription_id
    `);
    return rows.map((row) => row.provider_subscription_id);
  }
}
