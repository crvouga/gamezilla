import type { AuthServerPort } from '@pkgs/auth-root-shared-ts/auth-server-port';
import type { VerifiedSession } from '@pkgs/auth-root-shared-ts/verified-session';
import type { Clock } from '@pkgs/clock-shared-ts/types';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import sql from '@pkgs/sql-root-shared-ts/sql';
import type { CreateId } from '@pkgs/uuid-shared-ts/create-id';
import { assertUuid } from '@pkgs/uuid-shared-ts/uuid';
import { AnonUserService } from './anon-user-service';
import type { AppAuthContext } from './auth-context';
import { buildAppAuthContext } from './auth-context';
import { assertDeviceId } from './device-id';
import { EnsureInternalAccountUseCase } from './ensure-internal-account-use-case';
import { sessionTelemetryPopulation } from './session-telemetry-population';

const ACCOUNT_CACHE_TTL_MS = 60_000;
const ACCOUNT_CACHE_MAX = 128;
type AccountCacheEntry = { readonly accountId: string; readonly exp: number };
type AccountCache = Map<string, AccountCacheEntry>;
const accountIdCaches = new WeakMap<SqlClient, AccountCache>();

function cacheFor(db: SqlClient): AccountCache {
  let cache = accountIdCaches.get(db);
  if (cache === undefined) {
    cache = new Map();
    accountIdCaches.set(db, cache);
  }
  return cache;
}

function accountCacheKey(deviceId: string, externalUserId: string): string {
  return `${deviceId}\0${externalUserId}`;
}

function readCachedAccountId(
  cache: AccountCache,
  key: string,
  now: () => number
): string | null {
  const hit = cache.get(key);
  if (hit === undefined) return null;
  if (hit.exp <= now()) {
    cache.delete(key);
    return null;
  }
  return hit.accountId;
}

function writeCachedAccountId(
  cache: AccountCache,
  key: string,
  accountId: string,
  now: () => number
): void {
  if (cache.size >= ACCOUNT_CACHE_MAX) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(key, {
    accountId,
    exp: now() + ACCOUNT_CACHE_TTL_MS,
  });
}

type ExistingAccountRow = {
  readonly user_id: string;
  readonly user_deleted_at: string | null;
};

type ResolvedAccount = {
  readonly accountId: string;
  readonly session: VerifiedSession;
  readonly synthetic?: boolean;
};

export class BearerAuthResolver {
  constructor(
    private readonly sql: SqlClient,
    private readonly authServer: AuthServerPort,
    private readonly time: {
      readonly clock: Clock;
      readonly createId: CreateId;
    }
  ) {}

  private async lookupExistingAccount(
    externalUserId: string
  ): Promise<
    | { readonly kind: 'missing' }
    | { readonly kind: 'deleted' }
    | { readonly kind: 'live'; readonly accountId: string }
  > {
    const rows = await this.sql.query(sql<ExistingAccountRow>`
      SELECT ea.user_id, u.deleted_at AS user_deleted_at
      FROM auth_external_accounts ea
      LEFT JOIN auth_users u ON u.id = ea.user_id
      WHERE ea.provider = ${this.authServer.provider}
        AND ea.external_id = ${externalUserId}
      LIMIT 1
    `);
    const row = rows[0];
    if (row === undefined) return { kind: 'missing' };
    if (row.user_deleted_at !== null || row.user_id.length === 0) {
      return { kind: 'deleted' };
    }
    return { kind: 'live', accountId: row.user_id };
  }

  private async isLiveUser(userId: string): Promise<boolean> {
    const live = await this.sql.query(
      sql<
        Record<string, unknown>
      >`SELECT id FROM auth_users WHERE id = ${userId} AND deleted_at IS NULL LIMIT 1`
    );
    return live.length > 0;
  }

  private async resolveOrProvision(
    session: VerifiedSession,
    deviceId: string
  ): Promise<ResolvedAccount | null> {
    const cacheKey = accountCacheKey(deviceId, session.externalUserId);
    const cache = cacheFor(this.sql);
    const cached = readCachedAccountId(cache, cacheKey, this.time.clock.now);
    if (cached !== null) {
      return (await this.isLiveUser(cached))
        ? { accountId: cached, session }
        : null;
    }

    const existing = await this.lookupExistingAccount(session.externalUserId);
    if (existing.kind === 'deleted') return null;
    if (existing.kind === 'live') {
      writeCachedAccountId(
        cache,
        cacheKey,
        existing.accountId,
        this.time.clock.now
      );
      return { accountId: existing.accountId, session };
    }

    const upgradeUserId = await new AnonUserService(
      this.sql,
      this.time
    ).findUserIdByDeviceId(deviceId);
    const synthetic = await sessionTelemetryPopulation(this.sql, session);
    const accountId = await new EnsureInternalAccountUseCase(
      this.sql,
      this.time,
      this.authServer
    ).execute({
      externalUserId: session.externalUserId,
      ...(synthetic === undefined ? {} : { synthetic }),
      upgradeUserId,
    });
    if (accountId === null || !(await this.isLiveUser(accountId))) {
      return null;
    }
    writeCachedAccountId(cache, cacheKey, accountId, this.time.clock.now);
    return {
      accountId,
      session,
      ...(synthetic === undefined ? {} : { synthetic }),
    };
  }

  async resolveAccountId(
    bearerToken: string,
    deviceId: string
  ): Promise<string | null> {
    assertUuid(deviceId, 'deviceId must be a valid UUID');
    const trimmed = bearerToken.trim();
    if (trimmed.length === 0) return null;

    const session = await this.authServer.verifySessionToken(trimmed);
    if (session === null) return null;

    const resolved = await this.resolveOrProvision(session, deviceId);
    return resolved?.accountId ?? null;
  }

  async buildAppAuthContext(
    bearerToken: string,
    deviceId: string
  ): Promise<AppAuthContext | null> {
    assertUuid(deviceId, 'deviceId must be a valid UUID');
    const trimmed = bearerToken.trim();
    if (trimmed.length === 0) return null;

    const session = await this.authServer.verifySessionToken(trimmed);
    if (session === null) return null;

    const resolved = await this.resolveOrProvision(session, deviceId);
    if (resolved === null) return null;

    assertDeviceId(deviceId);
    const synthetic =
      'synthetic' in resolved
        ? resolved.synthetic
        : await sessionTelemetryPopulation(this.sql, session);
    return buildAppAuthContext({
      deviceId,
      accountId: resolved.accountId,
      myId: resolved.accountId,
      isAnon: false,
      ...(synthetic === undefined ? {} : { synthetic }),
      ...(session.authenticatedAt === null
        ? {}
        : { authenticatedAtMs: session.authenticatedAt.getTime() }),
    });
  }
}
