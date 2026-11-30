import { defineTable } from '@pkgs/db-schema-root-shared-ts/define-table';

export const permissionQuotaLedger = defineTable({
  domain: 'permissions',
  name: 'permissions_quota_ledger',
  columns: {
    owner_id: 'text',
    quota: 'text',
    idempotency_key: 'text',
    amount: 'integer',
    consumed_at: 'timestamp',
    policy_version: 'text',
  },
  uniqueIndexes: [['owner_id', 'idempotency_key']],
  indexes: [['owner_id', 'quota', 'consumed_at']],
});

export const PERMISSIONS_TABLES = [permissionQuotaLedger] as const;
