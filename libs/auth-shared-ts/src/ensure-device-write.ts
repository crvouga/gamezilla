import type { SqlTx } from '@pkgs/sql-client-root-shared-ts/interface';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { managedInsertColumns } from '@pkgs/sync-engine-shared-ts/managed-columns';
import type { CreateId } from '@pkgs/uuid-shared-ts/create-id';

export type DeviceSnapshot = Readonly<Record<string, string | null>>;

export type EnsureDeviceInput = {
  readonly deviceId: string;
  readonly snapshot: DeviceSnapshot;
};

type DeviceRow = Record<string, unknown>;

function normString(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  if (typeof v === 'string') {
    const t = v.trim();
    return t.length > 0 ? t : null;
  }
  if (typeof v === 'number' && !Number.isNaN(v)) return String(v);
  return null;
}

function isDeviceRowComplete(
  row: DeviceRow | undefined,
  deviceId: string
): row is DeviceRow {
  if (row === undefined) return false;
  return row['id'] === deviceId && typeof row['created_at'] === 'string';
}

export const DEVICE_ATTRIBUTE_COLUMNS = [
  'platform',
  'os_name',
  'os_version',
  'device_model_name',
  'device_brand',
  'device_name',
  'app_version',
  'app_build_number',
  'user_agent',
] as const;

type DeviceAttributeColumn = (typeof DEVICE_ATTRIBUTE_COLUMNS)[number];

export function deviceAttribute(
  snapshot: Readonly<Record<string, string | null | undefined>>,
  column: DeviceAttributeColumn
): string | null {
  const value = snapshot[column];
  return typeof value === 'string' ? value : null;
}

export function nextDeviceAttribute(
  snapshot: Readonly<Record<string, string | null | undefined>>,
  stored: Readonly<Record<string, unknown>>,
  column: DeviceAttributeColumn
): string | null {
  const incoming = snapshot[column];
  if (typeof incoming === 'string') return incoming;
  const previous = stored[column];
  return typeof previous === 'string' ? previous : null;
}

export class DeviceWriteRepository {
  constructor(private readonly db: SqlTx) {}

  async ensureRow(args: {
    readonly deviceId: string;
    readonly snapshot: DeviceSnapshot;
    readonly now: () => number;
    readonly createId: CreateId;
  }): Promise<void> {
    const { deviceId, snapshot, now, createId } = args;
    const rows = await this.db.query(sql<DeviceRow>`
      SELECT *
      FROM auth_devices
      WHERE id = ${deviceId}
      LIMIT 1
    `);
    const row = rows[0];
    const nowIso = new Date(now()).toISOString();
    if (!isDeviceRowComplete(row, deviceId)) {
      await this.insertDeviceRow({ deviceId, now: nowIso, snapshot, createId });
      return;
    }
    await this.updateDeviceRow(deviceId, row, snapshot, nowIso);
  }

  private async insertDeviceRow(args: {
    readonly deviceId: string;
    readonly now: string;
    readonly snapshot: DeviceSnapshot;
    readonly createId: CreateId;
  }): Promise<void> {
    const { deviceId, now, snapshot, createId } = args;
    const managed = managedInsertColumns(
      createId,
      () => new Date(now).getTime(),
      deviceId
    );
    await this.db.run(sql<void>`
      INSERT INTO auth_devices (
        id, created_at, updated_at, first_seen_at, last_seen_at,
        platform, os_name, os_version, device_model_name, device_brand,
        device_name, app_version, app_build_number, user_agent
      ) VALUES (
        ${managed.id}, ${managed.created_at}, ${managed.updated_at}, ${now}, ${now},
        ${deviceAttribute(snapshot, 'platform')},
        ${deviceAttribute(snapshot, 'os_name')},
        ${deviceAttribute(snapshot, 'os_version')},
        ${deviceAttribute(snapshot, 'device_model_name')},
        ${deviceAttribute(snapshot, 'device_brand')},
        ${deviceAttribute(snapshot, 'device_name')},
        ${deviceAttribute(snapshot, 'app_version')},
        ${deviceAttribute(snapshot, 'app_build_number')},
        ${deviceAttribute(snapshot, 'user_agent')}
      )
    `);
  }

  private async updateDeviceRow(
    deviceId: string,
    row: DeviceRow,
    snapshot: DeviceSnapshot,
    now: string
  ): Promise<void> {
    const existingFirst = normString(row['first_seen_at']);
    const created = normString(row['created_at']);
    const firstSeen = existingFirst ?? created ?? now;
    await this.db.run(sql<void>`
      UPDATE auth_devices SET
        last_seen_at = ${now},
        updated_at = ${now},
        first_seen_at = ${firstSeen},
        platform = ${nextDeviceAttribute(snapshot, row, 'platform')},
        os_name = ${nextDeviceAttribute(snapshot, row, 'os_name')},
        os_version = ${nextDeviceAttribute(snapshot, row, 'os_version')},
        device_model_name = ${nextDeviceAttribute(snapshot, row, 'device_model_name')},
        device_brand = ${nextDeviceAttribute(snapshot, row, 'device_brand')},
        device_name = ${nextDeviceAttribute(snapshot, row, 'device_name')},
        app_version = ${nextDeviceAttribute(snapshot, row, 'app_version')},
        app_build_number = ${nextDeviceAttribute(snapshot, row, 'app_build_number')},
        user_agent = ${nextDeviceAttribute(snapshot, row, 'user_agent')}
      WHERE id = ${deviceId}
    `);
  }
}
