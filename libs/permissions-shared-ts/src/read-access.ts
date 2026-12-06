import { ClientConfigKey } from '@libs/app-config-shared-ts/client-config-keys';
import type { ClientConfigDbRow } from '@libs/app-config-shared-ts/parse-client-config';
import { parseClientConfigRows } from '@libs/app-config-shared-ts/parse-client-config';
import type { Facts } from '@pkgs/permissions-shared-ts/facts';
import type { PermissionPolicy } from '@pkgs/permissions-shared-ts/policy';
import {
  getRequestReadScope,
  type RequestReadScope,
  requestReadVersion,
} from '@pkgs/sql-client-root-shared-ts/statement-cache';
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

const ACCESS_CACHE_KEY = 'access';

type ConfigCacheEntry = {
  readonly version: number;
  readonly promise: Promise<readonly ClientConfigDbRow[]>;
};

type SubscriptionCacheEntry = {
  readonly version: number;
  readonly byAccount: Map<string, Promise<SubscriptionRow[]>>;
};

const configReadCaches = new WeakMap<RequestReadScope, ConfigCacheEntry>();
const subscriptionReadCaches = new WeakMap<
  RequestReadScope,
  SubscriptionCacheEntry
>();

async function queryAccessConfig(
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

async function readAccessConfig(
  db: AccessReader
): Promise<readonly ClientConfigDbRow[]> {
  const scope = getRequestReadScope(db);
  if (scope === undefined) return queryAccessConfig(db);
  const version = requestReadVersion(scope, ACCESS_CACHE_KEY);
  const cached = configReadCaches.get(scope);
  if (cached !== undefined && cached.version === version) {
    return cached.promise;
  }
  const promise = queryAccessConfig(db).catch((error: unknown) => {
    if (configReadCaches.get(scope)?.promise === promise) {
      configReadCaches.delete(scope);
    }
    throw error;
  });
  configReadCaches.set(scope, { version, promise });
  return promise;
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

async function querySubscriptionRows(
  db: AccessReader,
  accountId: string
): Promise<SubscriptionRow[]> {
  return subscriptionRowsOf(
    await db.query(sql<Row>`
          SELECT status, current_period_end, cancel_at_period_end, confirmed_at
          FROM billing_subscriptions
          WHERE account_id = ${accountId}
            AND deleted_at IS NULL
          ORDER BY updated_at DESC
          LIMIT 50
        `)
  );
}

function subscriptionBucketFor(
  scope: RequestReadScope,
  version: number
): Map<string, Promise<SubscriptionRow[]>> {
  const existing = subscriptionReadCaches.get(scope);
  if (existing !== undefined && existing.version === version) {
    return existing.byAccount;
  }
  const fresh: SubscriptionCacheEntry = { version, byAccount: new Map() };
  subscriptionReadCaches.set(scope, fresh);
  return fresh.byAccount;
}

async function readSubscriptionRows(
  db: AccessReader,
  identity: AccessIdentity
): Promise<SubscriptionRow[]> {
  const accountId = identity.accountId;
  if (identity.isAnon || accountId === null) return [];
  const scope = getRequestReadScope(db);
  if (scope === undefined) return querySubscriptionRows(db, accountId);
  const byAccount = subscriptionBucketFor(
    scope,
    requestReadVersion(scope, ACCESS_CACHE_KEY)
  );
  const cached = byAccount.get(accountId);
  if (cached !== undefined) return cached;
  const promise = querySubscriptionRows(db, accountId).catch(
    (error: unknown) => {
      if (byAccount.get(accountId) === promise) byAccount.delete(accountId);
      throw error;
    }
  );
  byAccount.set(accountId, promise);
  return promise;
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
