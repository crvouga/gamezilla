import sql from '@pkgs/sql-root-shared-ts/sql';
import { createQuery } from '@pkgs/sync-engine-client-ts/create-query';
import { type Accessor, createMemo } from 'solid-js';
import type {
  AccountDeviceRow,
  AccountDeviceView,
} from './account-device-view';
import { accountDeviceViewOf } from './account-device-view';
import { useDeviceSessionFacts } from './use-device-session-facts';

export type AccountDevice = {
  readonly isLoading: Accessor<boolean>;
  readonly device: Accessor<AccountDeviceView | null>;
};

export function useAccountDevice(deviceId: Accessor<string>): AccountDevice {
  const facts = useDeviceSessionFacts();
  const query = createQuery(
    () => sql<AccountDeviceRow>`
    SELECT
      id,
      created_at,
      platform,
      os_name,
      os_version,
      device_model_name,
      device_brand,
      device_name,
      app_version,
      app_build_number,
      user_agent,
      first_seen_at,
      last_seen_at
    FROM auth_devices
    WHERE id = ${deviceId()}
  `
  );
  const device = createMemo(() => {
    const row = query.rows()[0];
    return row === undefined ? null : accountDeviceViewOf(row, facts());
  });
  return { isLoading: query.isLoading, device };
}
