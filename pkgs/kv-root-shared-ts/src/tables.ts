import { defineTable } from '@pkgs/db-schema-root-shared-ts/define-table';
import { registerTables } from '@pkgs/db-schema-root-shared-ts/register-tables';

export const KV_TABLE = 'kv';

export const kvTable = defineTable({
  domain: 'kv',
  name: 'kv',
  columns: {
    key: 'text',
    value: 'json',
  },
  uniqueIndexes: ['key'],
});

export const kvSchema = registerTables([kvTable]);
