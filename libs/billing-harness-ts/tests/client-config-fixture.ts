import { defineTable } from '@pkgs/db-schema-root-shared-ts/define-table';

export const clientConfigFixture = defineTable({
  domain: 'client_config',
  name: 'client_config',
  columns: { value: 'json' },
});
