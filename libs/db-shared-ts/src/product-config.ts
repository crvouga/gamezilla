import { NAMESPACE } from '@libs/product-identity-shared-ts/product-identity';

export const PRODUCT_CONFIG = {
  postgres: {
    schema: 'public',
    productionHostnames: [] as const,
  },
  objectStore: {
    namespace: NAMESPACE,
  },
} as const;
