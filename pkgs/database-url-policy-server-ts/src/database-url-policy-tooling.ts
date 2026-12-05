// @io-wall-ok environment
import type { DatabaseUrlPolicyOptions } from '@pkgs/database-url-policy-shared-ts/database-url-policy';
import { assertNonProdDatabaseUrl } from '@pkgs/database-url-policy-shared-ts/database-url-policy';

export type ToolingDatabaseUrlPolicyDeps = {
  readonly repoRoot: string;
  readonly fetchFn: (
    input: RequestInfo | URL,
    init?: RequestInit
  ) => Promise<Response>;
  readonly productionEnvs: readonly string[];
};

export async function resolveProductionDatabaseUrlsFromSecretStore(
  _deps: ToolingDatabaseUrlPolicyDeps
): Promise<readonly string[]> {
  const url = (process.env['PRODUCTION_DATABASE_URL'] ?? '').trim();
  return url.length > 0 ? [url] : [];
}

export async function assertNonProdDatabaseUrlForTooling(
  url: string,
  deps: ToolingDatabaseUrlPolicyDeps,
  context: Record<string, unknown> = {},
  options?: DatabaseUrlPolicyOptions
): Promise<void> {
  const productionUrls =
    await resolveProductionDatabaseUrlsFromSecretStore(deps);
  await assertNonProdDatabaseUrl(url, context, {
    productionUrls,
    ...(options?.productionHostnames !== undefined
      ? { productionHostnames: options.productionHostnames }
      : {}),
  });
}
