import { defineTable } from '@pkgs/db-schema-root-shared-ts/define-table';

export const authUsers = defineTable({
  domain: 'auth',
  name: 'auth_users',
  columns: {
    is_anon: 'boolean',
    synthetic_at: 'timestamp',
  },
});

export const authDevices = defineTable({
  domain: 'auth',
  name: 'auth_devices',
  columns: {
    platform: 'text',
    os_name: 'text',
    os_version: 'text',
    device_model_name: 'text',
    device_brand: 'text',
    device_name: 'text',
    app_version: 'text',
    app_build_number: 'text',
    user_agent: 'text',
    first_seen_at: 'timestamp',
    last_seen_at: 'timestamp',
    account_id: 'text',
    user_id: 'text',
  },
});

export const authExternalAccounts = defineTable({
  domain: 'auth',
  name: 'auth_external_accounts',
  columns: {
    user_id: 'text',
    provider: 'text',
    external_id: 'text',
    metadata: 'json',
  },
  uniqueIndexes: [
    ['provider', 'external_id'],
    ['user_id', 'provider'],
  ],
});

export const authAccountDevices = defineTable({
  domain: 'auth',
  name: 'auth_account_devices',
  columns: {
    user_id: 'text',
    device_id: 'text',
  },
  uniqueIndexes: [['user_id', 'device_id']],
  indexes: [['device_id', 'user_id']],
});

const authConsumedRoomTickets = defineTable({
  domain: 'auth',
  name: 'auth_consumed_room_tickets',
  columns: {
    expires_at: 'timestamp',
  },
  indexes: ['expires_at'],
});

export const AUTH_TABLES = [
  authUsers,
  authDevices,
  authExternalAccounts,
  authAccountDevices,
  authConsumedRoomTickets,
] as const;
