import { AccountDeviceMembership } from '@libs/auth-shared-ts/account-device-membership';
import { assertDeviceId } from '@libs/auth-shared-ts/device-id';
import { ExternalAccountRepository } from '@libs/auth-shared-ts/external-account-repository';
import type { AuthServerPort } from '@pkgs/auth-root-shared-ts/auth-server-port';
import type { AuthUser } from '@pkgs/auth-root-shared-ts/auth-user';
import type { VerifiedSession } from '@pkgs/auth-root-shared-ts/verified-session';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import type { Value } from '@pkgs/sql-root-shared-ts/sql';
import sql, { join, raw } from '@pkgs/sql-root-shared-ts/sql';
import { managedInsertColumns } from '@pkgs/sync-engine-shared-ts/managed-columns';
import type { CreateId } from '@pkgs/uuid-shared-ts/create-id';
import { assertUuid } from '@pkgs/uuid-shared-ts/uuid';
import { LinkedIdentityMirror } from './linked-identity-mirror';

type DeviceAttributes = Record<string, string | null>;

type DeviceWriteArgs = {
  deviceId: string;
  userId: string;
  attributes: DeviceAttributes;
  now: () => number;
  createId: CreateId;
};

export class AuthSnapshotRefresher {
  constructor(
    private readonly db: SqlClient,
    private readonly authServer: AuthServerPort
  ) {}

  async refresh(args: {
    bearerToken: string;
    accountId: string;
    deviceId: string;
    deviceAttributes: Record<string, string | null>;
    now: () => number;
    createId: CreateId;
  }): Promise<readonly string[]> {
    const {
      bearerToken,
      accountId,
      deviceId,
      deviceAttributes,
      now,
      createId,
    } = args;
    assertUuid(accountId, 'accountId must be UUID');
    assertDeviceId(deviceId);

    await this.upsertAuthUserFromBearer({
      bearerToken,
      accountId,
      now,
      createId,
    });
    const fromAccountId = await this.accountHoldingDevice(deviceId);
    await this.upsertDeviceRow({
      deviceId,
      userId: accountId,
      attributes: deviceAttributes,
      now,
      createId,
    });
    return await new AccountDeviceMembership(this.db, { now, createId }).move({
      deviceId,
      fromAccountId,
      toUserId: accountId,
      toIsAccount: true,
    });
  }

  private async accountHoldingDevice(deviceId: string): Promise<string | null> {
    const rows = await this.db.query(sql<{
      readonly user_id: string;
      readonly is_anon: unknown;
    }>`
      SELECT d.user_id, u.is_anon
      FROM auth_devices d
      JOIN auth_users u ON u.id = d.user_id
      WHERE d.id = ${deviceId}
      LIMIT 1
    `);
    const row = rows[0];
    if (row === undefined) return null;
    const anon =
      row.is_anon === true ||
      row.is_anon === 1 ||
      row.is_anon === '1' ||
      row.is_anon === 't';
    return anon ? null : row.user_id;
  }

  private async upsertAuthUserFromBearer(args: {
    bearerToken: string;
    accountId: string;
    now: () => number;
    createId: CreateId;
  }): Promise<void> {
    const { bearerToken, accountId, now, createId } = args;

    let session: VerifiedSession | null = null;
    try {
      session = await this.authServer.verifySessionToken(bearerToken);
    } catch {
      session = null;
    }
    if (session === null) return;

    let user: AuthUser | null = null;
    try {
      user = await this.authServer.getUser(session.externalUserId);
    } catch {
      user = null;
    }
    const email = session.email ?? user?.email ?? undefined;

    const externalAccounts = new ExternalAccountRepository(this.db);
    await externalAccounts.upsertExternalAccount({
      userId: accountId,
      provider: this.authServer.provider,
      externalId: session.externalUserId,
      metadata: email === undefined ? {} : { email },
      now,
      createId,
    });
    if (user !== null) {
      await new LinkedIdentityMirror(this.db, { now, createId }).mirror(
        accountId,
        user.identities
      );
    }
  }

  private async upsertDeviceRow(args: DeviceWriteArgs): Promise<void> {
    const { deviceId, userId, attributes, now } = args;
    const rows = await this.db.query(sql<DeviceRow>`
      SELECT *
      FROM auth_devices
      WHERE id = ${deviceId}
      LIMIT 1
    `);
    const existing = rows[0];
    const nowIso = new Date(now()).toISOString();

    if (existing === undefined) {
      await this.insertDeviceRow(args);
      return;
    }
    await this.updateDeviceRow({
      deviceId,
      userId,
      attributes,
      existing,
      nowIso,
    });
  }

  private async insertDeviceRow(args: DeviceWriteArgs): Promise<void> {
    const { deviceId, userId, attributes, now, createId } = args;
    const managed = managedInsertColumns(createId, now, deviceId);
    const cols: string[] = [
      'id',
      'created_at',
      'updated_at',
      'user_id',
      'first_seen_at',
      'last_seen_at',
    ];
    const vals: Value[] = [
      managed.id,
      managed.created_at,
      managed.updated_at,
      userId,
      managed.created_at,
      managed.created_at,
    ];
    for (const [key, value] of Object.entries(attributes)) {
      if (value === null) continue;
      cols.push(key);
      vals.push(value);
    }
    await this.db.run(sql<void>`
      INSERT INTO auth_devices (${raw(cols.join(', '))})
      VALUES ${join(vals, ', ', '(', ')')}
    `);
  }

  private async updateDeviceRow(args: {
    deviceId: string;
    userId: string;
    attributes: DeviceAttributes;
    existing: DeviceRow;
    nowIso: string;
  }): Promise<void> {
    const { deviceId, userId, attributes, existing, nowIso } = args;
    const existingFirst = readNullableString(existing['first_seen_at']);
    const created = readNullableString(existing['created_at']);
    const updates: Record<string, string> = {
      user_id: userId,
      last_seen_at: nowIso,
      updated_at: nowIso,
      ...(existingFirst === null
        ? { first_seen_at: created !== null ? created : nowIso }
        : {}),
    };
    for (const [key, next] of Object.entries(attributes)) {
      if (next === null) continue;
      if (existing[key] !== next) {
        updates[key] = next;
      }
    }
    const entries = Object.entries(updates);
    if (entries.length === 0) return;
    const sets = join(
      entries.map(([column, value]) => sql<void>`${raw(column)} = ${value}`)
    );
    await this.db.run(sql<void>`
      UPDATE auth_devices
      SET ${sets}
      WHERE id = ${deviceId}
    `);
  }
}

type DeviceRow = Record<string, unknown>;

function readNullableString(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const t = v.trim();
  return t.length > 0 ? t : null;
}
