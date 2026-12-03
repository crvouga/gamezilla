// @io-wall-ok environment
import { assertNonProdDatabaseUrl as assertNonProdDatabaseUrlWith } from '@pkgs/database-url-policy-shared-ts/database-url-policy';

import { PRODUCT_CONFIG } from './product-config';

export async function assertNonProdDatabaseUrl(
  url: string,
  context: Record<string, unknown> = {},
  options?: { readonly productionUrls?: readonly string[] }
): Promise<void> {
  await assertNonProdDatabaseUrlWith(url, context, {
    ...options,
    productionHostnames: PRODUCT_CONFIG.postgres.productionHostnames,
  });
}
