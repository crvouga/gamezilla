import { createPostgresDbScope } from '@pkgs/sql-client-root-shared-ts/postgres-db-scope';

import { PRODUCT_CONFIG } from './product-config';

export function appPostgresDbScope() {
  return createPostgresDbScope(PRODUCT_CONFIG.postgres.schema);
}

export function appObjectStoreRootPrefix(): `${string}/` {
  return `${PRODUCT_CONFIG.objectStore.namespace}/`;
}
