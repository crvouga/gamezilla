import { assert } from '@pkgs/assert-root-shared-ts/singleton';
import type { AuthServerPort } from '@pkgs/auth-root-shared-ts/auth-server-port';
import type { Clock } from '@pkgs/clock-shared-ts/types';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import querySql from '@pkgs/sql-root-shared-ts/sql';
import type { CreateId } from '@pkgs/uuid-shared-ts/create-id';
import { AnonUserService } from './anon-user-service';
import type { AppAuth, AppAuthContext, AppClientContext } from './auth-context';
import { appAuth, buildAppAuthContext } from './auth-context';
import { BearerAuthResolver } from './bearer-resolve';
import { assertDeviceId } from './device-id';

export const ANON_ID_HEADER = 'x-anon-id';

const UNAUTH_CLIENT_CONTEXT: AppClientContext = {};

async function buildAnonAppAuthContext(
  sql: SqlClient,
  deviceId: string,
  time: { readonly clock: Clock; readonly createId: CreateId }
): Promise<AppAuthContext | null> {
  assertDeviceId(deviceId);
  const anonUsers = new AnonUserService(sql, time);
  const userId = await anonUsers.findUserIdByDeviceId(deviceId);
  if (userId === null) return null;
  const state = await anonUsers.readUserAnonState(userId);
  if (!state.exists || !state.isAnon) return null;
  return buildAppAuthContext({
    ...(state.synthetic ? { synthetic: true } : {}),
    deviceId,
    accountId: userId,
    myId: userId,
    isAnon: state.isAnon,
  });
}

export class SessionAuth {
  constructor(
    private readonly authServer: AuthServerPort,
    private readonly time: {
      readonly clock: Clock;
      readonly createId: CreateId;
    },
    private readonly admit?: (db: SqlClient, auth: AppAuth) => Promise<void>
  ) {}

  async resolveAuthContext(
    sql: SqlClient,
    request: Request
  ): Promise<Readonly<Record<string, unknown>>> {
    const header = request.headers.get('Authorization');
    const anonRaw = request.headers.get(ANON_ID_HEADER)?.trim() ?? '';

    if (header === null || !header.startsWith('Bearer ')) {
      return this.resolveAnonymousContext(sql, anonRaw);
    }

    const token = header.slice('Bearer '.length).trim();
    assert.ok(token.length > 0, 'Bearer token must be non-empty');

    if (anonRaw.length === 0) {
      return UNAUTH_CLIENT_CONTEXT;
    }
    return this.resolveBearerContext(sql, request, token, anonRaw);
  }

  private async resolveAnonymousContext(
    sql: SqlClient,
    anonRaw: string
  ): Promise<Readonly<Record<string, unknown>>> {
    if (anonRaw.length === 0) return UNAUTH_CLIENT_CONTEXT;
    return (
      (await buildAnonAppAuthContext(sql, anonRaw, this.time)) ??
      UNAUTH_CLIENT_CONTEXT
    );
  }

  private async resolveBearerContext(
    sql: SqlClient,
    request: Request,
    token: string,
    anonRaw: string
  ): Promise<Readonly<Record<string, unknown>>> {
    const ctx = await new BearerAuthResolver(
      sql,
      this.authServer,
      this.time
    ).buildAppAuthContext(token, anonRaw);
    if (ctx !== null) {
      const decoded = appAuth(ctx);
      if (decoded !== null) await this.admit?.(sql, decoded);
      return ctx;
    }
    if (await isAccountDeletedRequest(sql, request, anonRaw)) {
      return { accountDeleted: true };
    }
    return this.resolveAnonymousContext(sql, anonRaw);
  }
}

async function isAccountDeletedRequest(
  sql: SqlClient,
  request: Request,
  deviceId: string
): Promise<boolean> {
  if (
    request.method !== 'POST' ||
    !new URL(request.url).pathname.endsWith('/mutations')
  ) {
    return false;
  }
  assertDeviceId(deviceId);
  const deleted = await sql.query(
    querySql<{
      id: string;
    }>`SELECT u.id FROM auth_account_devices d JOIN auth_users u ON u.id = d.user_id WHERE d.device_id = ${deviceId} AND u.deleted_at IS NOT NULL LIMIT 1`
  );
  return deleted.length > 0;
}
