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
import type { Sql, SqlFragment } from '@pkgs/sql-root-shared-ts/sql';
import sql from '@pkgs/sql-root-shared-ts/sql';
import type { SubscriptionRow } from './access-facts';
import { governingSubscription, resolveAccessFacts } from './access-facts';
import type {
  AudienceLevel,
  PersonRelation,
  PersonScope,
  ProfileSection,
} from './access-scope';
import { PROFILE_SECTIONS } from './access-scope';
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

const MISSING_RELATION = /no such table|relation "[^"]+" does not exist/;

async function rowsOrEmpty(
  db: AccessReader,
  statement: Sql<Row>
): Promise<readonly Row[]> {
  try {
    return await db.query(statement);
  } catch (error) {
    if (MISSING_RELATION.test(String(error))) return [];
    throw error;
  }
}

function audienceOf(value: unknown): AudienceLevel {
  return value === 'friends' || value === 'nobody' ? value : 'everyone';
}

function friendRequestsOf(
  value: unknown
): NonNullable<PersonScope['friendRequestsFrom']> {
  return value === 'friends_of_friends' || value === 'nobody'
    ? value
    : 'everyone';
}

function flagOf(value: unknown): boolean {
  return value === true || value === 1;
}

function privacyOf(
  row: Row | undefined
): Omit<PersonScope, 'relation' | 'friendInCommon'> {
  const sections: Partial<Record<ProfileSection, AudienceLevel>> = {};
  for (const section of PROFILE_SECTIONS) {
    sections[section] = audienceOf(row?.[`${section}_visibility`]);
  }
  return {
    accountPrivate: flagOf(row?.['account_private']),
    friendRequestsFrom: friendRequestsOf(row?.['friend_requests_policy']),
    spaceInvitesFrom: audienceOf(row?.['space_invites_policy']),
    sections,
  };
}

function pairOf(a: string, b: string): readonly [string, string] {
  return a < b ? [a, b] : [b, a];
}

type PersonFacts = {
  readonly blocked: SqlFragment;
  readonly friend: SqlFragment;
  readonly friendInCommon: SqlFragment;
};

function friendIdsOf(userId: string): SqlFragment {
  return sql`
    SELECT user_high AS fid FROM friends_friendships
    WHERE user_low = ${userId} AND deleted_at IS NULL
    UNION ALL
    SELECT user_low AS fid FROM friends_friendships
    WHERE user_high = ${userId} AND deleted_at IS NULL
  `;
}

function personFactsOf(viewerId: string, targetId: string): PersonFacts {
  const [low, high] = pairOf(viewerId, targetId);
  return {
    blocked: sql`
      SELECT 1 AS hit FROM friends_blocks
      WHERE deleted_at IS NULL AND blocker_id = ${viewerId} AND blocked_id = ${targetId}
      UNION ALL
      SELECT 1 AS hit FROM friends_blocks
      WHERE deleted_at IS NULL AND blocker_id = ${targetId} AND blocked_id = ${viewerId}
      LIMIT 1
    `,
    friend: sql`
      SELECT 1 AS hit FROM friends_friendships
      WHERE user_low = ${low} AND user_high = ${high} AND deleted_at IS NULL
      LIMIT 1
    `,
    friendInCommon: sql`
      SELECT 1 AS hit FROM (${friendIdsOf(viewerId)}) AS viewer_friends
      INNER JOIN (${friendIdsOf(targetId)}) AS target_friends
        ON target_friends.fid = viewer_friends.fid
      LIMIT 1
    `,
  };
}

const PRIVACY_COLUMNS = sql`
  ps.account_private, ps.profile_visibility, ps.activity_visibility,
  ps.friends_visibility, ps.matches_visibility, ps.stats_visibility,
  ps.presence_visibility, ps.friend_requests_policy, ps.space_invites_policy
`;

function privacyFrom(targetId: string): SqlFragment {
  return sql`
    FROM (SELECT 1 AS anchor) AS anchor
    LEFT JOIN profile_privacy_settings AS ps
      ON ps.owner_id = ${targetId} AND ps.deleted_at IS NULL
  `;
}

async function readCombinedFacts(
  db: AccessReader,
  facts: PersonFacts,
  targetId: string
): Promise<Row> {
  const rows = await db.query(sql<Row>`
    WITH blocked_fact AS (${facts.blocked}),
      friend_fact AS (${facts.friend}),
      common_fact AS (${facts.friendInCommon})
    SELECT blocked_fact.hit AS is_blocked, friend_fact.hit AS is_friend,
      common_fact.hit AS has_friend_in_common, ${PRIVACY_COLUMNS}
    ${privacyFrom(targetId)}
    LEFT JOIN blocked_fact ON 1 = 1
    LEFT JOIN friend_fact ON 1 = 1
    LEFT JOIN common_fact ON 1 = 1
    LIMIT 1
  `);
  return rows[0] ?? {};
}

async function factOrFalse(
  db: AccessReader,
  fact: SqlFragment
): Promise<boolean> {
  const rows = await rowsOrEmpty(db, sql<Row>`${fact}`);
  return rows.length > 0;
}

async function readSeparateFacts(
  db: AccessReader,
  facts: PersonFacts,
  targetId: string
): Promise<Row> {
  const [blocked, friend, friendInCommon, privacy] = await Promise.all([
    factOrFalse(db, facts.blocked),
    factOrFalse(db, facts.friend),
    factOrFalse(db, facts.friendInCommon),
    rowsOrEmpty(
      db,
      sql<Row>`SELECT ${PRIVACY_COLUMNS} ${privacyFrom(targetId)} LIMIT 1`
    ),
  ]);
  return {
    ...privacy[0],
    is_blocked: blocked,
    is_friend: friend,
    has_friend_in_common: friendInCommon,
  };
}

async function readFacts(
  db: AccessReader,
  facts: PersonFacts,
  targetId: string
): Promise<Row> {
  try {
    return await readCombinedFacts(db, facts, targetId);
  } catch (error) {
    if (!MISSING_RELATION.test(String(error))) throw error;
    return readSeparateFacts(db, facts, targetId);
  }
}

function relationFrom(row: Row, isSelf: boolean): PersonRelation {
  if (isSelf) return 'self';
  if (flagOf(row['is_blocked'])) return 'blocked';
  return flagOf(row['is_friend']) ? 'friend' : 'other';
}

export async function readPersonScope(
  db: AccessReader,
  args: { readonly viewerId: string; readonly targetId: string }
): Promise<PersonScope> {
  const row = await readFacts(
    db,
    personFactsOf(args.viewerId, args.targetId),
    args.targetId
  );
  return {
    relation: relationFrom(row, args.viewerId === args.targetId),
    friendInCommon: flagOf(row['has_friend_in_common']),
    ...privacyOf(row),
  };
}
