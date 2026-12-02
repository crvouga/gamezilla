import { ClientConfigKey } from '@libs/app-config-shared-ts/client-config-keys';
import type { ClientConfigDbRow } from '@libs/app-config-shared-ts/parse-client-config';
import { parseClientConfigRows } from '@libs/app-config-shared-ts/parse-client-config';
import type { Facts } from '@pkgs/permissions-shared-ts/facts';
import type { PermissionPolicy } from '@pkgs/permissions-shared-ts/policy';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import sql from '@pkgs/sql-root-shared-ts/sql';
import type { SubscriptionRow } from './access-facts';
import { governingSubscription, resolveAccessFacts } from './access-facts';
import { parsePermissionPolicy } from './parse-permission-policy';
import type { AppLimit, AppPolicyKey } from './permission-catalog';

export type AccessReader = Pick<SqlClient, 'query'>;

export type AccessIdentity = {
  readonly actorId: string;
  readonly accountId: string | null;
  readonly isAnon: boolean;
};

const ACCESS_CONFIG_KEYS = [
  ClientConfigKey.permissionPolicy,
  ClientConfigKey.billingEnabled,
  ClientConfigKey.billingGracePeriodMs,
];

async function readAccessConfig(
  db: AccessReader
): Promise<readonly ClientConfigDbRow[]> {
  return db.query<ClientConfigDbRow>(sql<ClientConfigDbRow>`
    SELECT id, value, deleted_at FROM client_config
    WHERE id IN (${ACCESS_CONFIG_KEYS[0]}, ${ACCESS_CONFIG_KEYS[1]}, ${ACCESS_CONFIG_KEYS[2]})
      AND deleted_at IS NULL
  `);
}

function policyOf(
  rows: readonly ClientConfigDbRow[]
): PermissionPolicy<AppPolicyKey, AppLimit> {
  const row = rows.find((r) => r.id === ClientConfigKey.permissionPolicy);
  return parsePermissionPolicy(row === undefined ? null : row.value);
}

export async function readPermissionPolicy(
  db: AccessReader
): Promise<PermissionPolicy<AppPolicyKey, AppLimit>> {
  return policyOf(await readAccessConfig(db));
}

export async function readBillingGracePeriodMs(
  db: AccessReader
): Promise<number> {
  return parseClientConfigRows(await readAccessConfig(db))
    .billing_grace_period_ms;
}

export type AccessSnapshot = {
  readonly policy: PermissionPolicy<AppPolicyKey, AppLimit>;
  readonly facts: Facts;
};

export async function readAccess(
  db: AccessReader,
  identity: AccessIdentity,
  nowMs: number
): Promise<AccessSnapshot> {
  const signedIn = !identity.isAnon && identity.accountId !== null;
  const [configRows, subscriptions] = await Promise.all([
    readAccessConfig(db),
    signedIn
      ? db.query<SubscriptionRow>(sql<SubscriptionRow>`
          SELECT status, current_period_end, cancel_at_period_end, confirmed_at
          FROM billing_subscriptions
          WHERE account_id = ${identity.accountId}
            AND deleted_at IS NULL
          ORDER BY updated_at DESC
          LIMIT 50
        `)
      : Promise.resolve([]),
  ]);
  const config = parseClientConfigRows(configRows);
  return {
    policy: policyOf(configRows),
    facts: resolveAccessFacts({
      signedIn,
      accountId: identity.accountId,
      subscription: governingSubscription(subscriptions),
      nowMs,
      graceMs: config.billing_grace_period_ms,
      confirmedAtMs: nowMs,
      billingEnabled: config.billing_enabled,
    }),
  };
}
