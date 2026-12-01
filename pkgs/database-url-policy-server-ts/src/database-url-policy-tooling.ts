// @io-wall-ok environment
import type { DatabaseUrlPolicyOptions } from '@pkgs/database-url-policy-shared-ts/database-url-policy';
import { assertNonProdDatabaseUrl } from '@pkgs/database-url-policy-shared-ts/database-url-policy';
import { createRepoTreeObjectStore } from '@pkgs/object-store-node-fs-server-ts/repo-tree-store';
import { createToolingSecretStore } from '@pkgs/secret-provider-server-ts/create-configured-secret-store';

export type ToolingDatabaseUrlPolicyDeps = {
  readonly repoRoot: string;
  readonly fetchFn: (
    input: RequestInfo | URL,
    init?: RequestInit
  ) => Promise<Response>;
  readonly productionEnvs: readonly string[];
};

async function readDatabaseUrlOf(
  deps: ToolingDatabaseUrlPolicyDeps,
  env: string,
  token: string
): Promise<string | null> {
  try {
    const store = await createToolingSecretStore({
      repoRoot: deps.repoRoot,
      configStore: createRepoTreeObjectStore({ rootDir: deps.repoRoot }),
      envOverride: env,
      token,
      fetchFn: deps.fetchFn,
    });
    const raw =
      (await store.getOptional('DATABASE_URL'))?.readSecretValue() ?? '';
    const trimmed = raw.trim();
    return trimmed.length > 0 ? trimmed : null;
  } catch {
    return null;
  }
}

export async function resolveProductionDatabaseUrlsFromSecretStore(
  deps: ToolingDatabaseUrlPolicyDeps
): Promise<readonly string[]> {
  const token = (process.env['SECRETS_TOKEN'] ?? '').trim();
  if (token.length === 0) return [];
  const urls = await Promise.all(
    deps.productionEnvs.map((env) => readDatabaseUrlOf(deps, env, token))
  );
  return urls.filter((url): url is string => url !== null);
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
