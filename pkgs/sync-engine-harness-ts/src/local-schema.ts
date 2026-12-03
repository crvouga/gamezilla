import type { LocalDomainSchema } from '@pkgs/sync-engine-client-ts/local-schema-migrate';
import { EXAMPLE_APP_TABLES, exampleAppSchema } from './schema';

export const exampleLocalSchema: LocalDomainSchema = {
  domainSchema: exampleAppSchema,
  cacheTableNames: EXAMPLE_APP_TABLES,
};
