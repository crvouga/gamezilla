import { readUtf8, writeUtf8 } from '@pkgs/object-store-root-shared-ts/helpers';
import type { ObjectStore } from '@pkgs/object-store-root-shared-ts/interface';
import { INFISICAL_CLI_CONFIG_FILENAME } from '@pkgs/secret-provider-shared-ts/defaults';
import { resolveInfisicalEndpoint } from '@pkgs/secret-provider-shared-ts/resolve-endpoint';
import { readSecretsConfig } from '@pkgs/secrets-config-server-ts/secrets-scope';
import type { ResolvedSecretsScope } from '@pkgs/secrets-config-shared-ts/defaults';
import { SECRETS_DEFAULTS } from '@pkgs/secrets-config-shared-ts/defaults';

export async function ensureInfisicalCliConfig(
  store: ObjectStore,
  scope: ResolvedSecretsScope
): Promise<void> {
  const file = await readSecretsConfig(store);
  const defaultEnvironment = file.environment?.trim() || SECRETS_DEFAULTS.env;
  const body = `${JSON.stringify(
    {
      workspaceId: scope.projectId,
      defaultEnvironment,
      domain: resolveInfisicalEndpoint(scope),
    },
    null,
    2
  )}\n`;
  if ((await readUtf8(store, INFISICAL_CLI_CONFIG_FILENAME)) === body) {
    return;
  }
  await writeUtf8(
    store,
    INFISICAL_CLI_CONFIG_FILENAME,
    body,
    'application/json'
  );
}
