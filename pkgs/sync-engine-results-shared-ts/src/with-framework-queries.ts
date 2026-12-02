import type { QueryRegistry } from '@pkgs/sync-engine-shared-ts/queries-types';
import { operationOutcomeQuery } from './operation-query';

export function withFrameworkQueries(product: QueryRegistry): QueryRegistry {
  return {
    ...product,
    [operationOutcomeQuery.name]: operationOutcomeQuery,
  };
}
