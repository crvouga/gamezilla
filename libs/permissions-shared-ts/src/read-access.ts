import { ClientConfigKey } from '@libs/app-config-shared-ts/client-config-keys';
import type { ClientConfigDbRow } from '@libs/app-config-shared-ts/parse-client-config';
import { parseClientConfigRows } from '@libs/app-config-shared-ts/parse-client-config';
import type { Facts } from '@pkgs/permissions-shared-ts/facts';
import type { PermissionPolicy } from '@pkgs/permissions-shared-ts/policy';
import type { Sql } from '@pkgs/sql-root-shared-ts/sql';
import sql from '@pkgs/sql-root-shared-ts/sql';
import type { SubscriptionRow } from './access-facts';
import { governingSubscription, resolveAccessFacts } from './access-facts';
import { parsePermissionPolicy } from './parse-permission-policy';
import type { AppLimit, AppPolicyKey } from './permission-catalog';

type Row = Record<string, unknown>;

export type AccessReader = {
  readonly query: <T extends Row>(query: Sql<T>) => Promise<Row[]>;
};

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

function textOrNull(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

function flagOrNull(value: unknown): number | boolean | null {
  return typeof value === 'number' || typeof value === 'boolean' ? value : null;
}

function clientConfigRowsOf(rows: readonly Row[]): ClientConfigDbRow[] {
  return rows.flatMap((row) => {
    const id = row['id'];
    if (typeof id !== 'string') return [];
    return [
      {
        id,
        value: row['value'],
        deleted_at: textOrNull(row['deleted_at']),
      },
    ];
  });
}

function subscriptionRowsOf(rows: readonly Row[]): SubscriptionRow[] {
  return rows.map((row) => ({
    status: textOrNull(row['status']),
    current_period_end: textOrNull(row['current_period_end']),
    cancel_at_period_end: flagOrNull(row['cancel_at_period_end']),
    confirmed_at: textOrNull(row['confirmed_at']),
  }));
}

async function readAccessConfig(
  db: AccessReader
): Promise<readonly ClientConfigDbRow[]> {
  return clientConfigRowsOf(
    await db.query(sql<Row>`
    SELECT id, value, deleted_at FROM client_config
    WHERE id IN (${ACCESS_CONFIG_KEYS[0]}, ${ACCESS_CONFIG_KEYS[1]}, ${ACCESS_CONFIG_KEYS[2]})
      AND deleted_at IS NULL
  `)
  );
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

async function readSubscriptionRows(
  db: AccessReader,
  identity: AccessIdentity
): Promise<SubscriptionRow[]> {
  const signedIn = !identity.isAnon && identity.accountId !== null;
  if (!signedIn) return [];
  return subscriptionRowsOf(
    await db.query(sql<Row>`
          SELECT status, current_period_end, cancel_at_period_end, confirmed_at
          FROM billing_subscriptions
          WHERE account_id = ${identity.accountId}
            AND deleted_at IS NULL
          ORDER BY updated_at DESC
          LIMIT 50
        `)
  );
}

export async function readAccess(
  db: AccessReader,
  identity: AccessIdentity,
  nowMs: number
): Promise<AccessSnapshot> {
  const signedIn = !identity.isAnon && identity.accountId !== null;
  const [configRows, subscriptions] = await Promise.all([
    readAccessConfig(db),
    readSubscriptionRows(db, identity),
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
