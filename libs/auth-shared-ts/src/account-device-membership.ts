import type { SqlTx } from '@pkgs/sql-client-root-shared-ts/interface';
import sql from '@pkgs/sql-root-shared-ts/sql';
import {
  managedInsertColumns,
  managedUpdatedAtIso,
} from '@pkgs/sync-engine-shared-ts/managed-columns';
import type { CreateId } from '@pkgs/uuid-shared-ts/create-id';

type MembershipRow = {
  readonly id: string;
  readonly user_id: string;
  readonly deleted_at: string | null;
};

export class AccountDeviceMembership {
  constructor(
    private readonly tx: SqlTx,
    private readonly time: {
      readonly now: () => number;
      readonly createId: CreateId;
    }
  ) {}

  async move(args: {
    readonly deviceId: string;
    readonly fromAccountId: string | null;
    readonly toUserId: string;
    readonly toIsAccount: boolean;
  }): Promise<readonly string[]> {
    const { deviceId, fromAccountId, toUserId } = args;
    const rows = await this.rowsFor(deviceId);
    const left = new Set<string>();
    for (const row of rows) {
      if (row.user_id === toUserId || row.deleted_at !== null) continue;
      await this.setDeleted(row.id, managedUpdatedAtIso(this.time.now));
      left.add(row.user_id);
    }
    if (
      fromAccountId !== null &&
      fromAccountId !== toUserId &&
      !rows.some((row) => row.user_id === fromAccountId)
    ) {
      await this.insert(fromAccountId, deviceId, true);
      left.add(fromAccountId);
    }
    if (args.toIsAccount) {
      const mine = rows.find((row) => row.user_id === toUserId);
      if (mine === undefined) await this.insert(toUserId, deviceId, false);
      else if (mine.deleted_at !== null) await this.setDeleted(mine.id, null);
    }
    return [...left].sort();
  }

  async endAll(accountId: string): Promise<readonly string[]> {
    const rows = await this.tx.query(sql<{
      readonly id: string;
      readonly device_id: string;
    }>`
      SELECT id, device_id
      FROM auth_account_devices
      WHERE user_id = ${accountId} AND deleted_at IS NULL
      ORDER BY id
    `);
    const now = managedUpdatedAtIso(this.time.now);
    for (const row of rows) await this.setDeleted(row.id, now);
    return rows.map((row) => row.device_id);
  }

  private async rowsFor(deviceId: string): Promise<readonly MembershipRow[]> {
    return await this.tx.query(sql<MembershipRow>`
      SELECT id, user_id, deleted_at
      FROM auth_account_devices
      WHERE device_id = ${deviceId}
      ORDER BY id
    `);
  }

  private async setDeleted(
    id: string,
    deletedAt: string | null
  ): Promise<void> {
    await this.tx.run(sql<void>`
      UPDATE auth_account_devices
      SET deleted_at = ${deletedAt},
          updated_at = ${managedUpdatedAtIso(this.time.now)}
      WHERE id = ${id}
    `);
  }

  private async insert(
    userId: string,
    deviceId: string,
    left: boolean
  ): Promise<void> {
    const managed = managedInsertColumns(this.time.createId, this.time.now);
    await this.tx.run(sql<void>`
      INSERT INTO auth_account_devices (
        id, created_at, updated_at, deleted_at, user_id, device_id
      )
      VALUES (
        ${managed.id}, ${managed.created_at}, ${managed.updated_at},
        ${left ? managed.updated_at : null}, ${userId}, ${deviceId}
      )
    `);
  }
}
