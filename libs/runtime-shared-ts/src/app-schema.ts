import { assertProductSchema } from '@pkgs/db-schema-root-shared-ts/product-schema';

import { APP } from './app-subs';

export const APP_SCHEMA_DOMAINS = APP.domains;

export const appSchema = APP.schema;

assertProductSchema(appSchema);

export const LOCAL_DOMAIN_TABLE_NAMES = APP.tableNames;
