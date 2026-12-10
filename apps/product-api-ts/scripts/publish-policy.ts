// @io-wall-ok environment
import { assertNonProdDatabaseUrlForTooling } from '@libs/db-server-ts/database-url-policy-tooling';
import { appPostgresDbScope } from '@libs/db-shared-ts/scope';
import { isProductionEnv } from '@libs/infra-shared-ts/env-file';
import {
  ENV_FILES,
  LOCAL_SECRETS_ENV,
  PRODUCTION_ENV_NAMES,
  secretsEnv,
} from '@libs/infra-shared-ts/envs';
import { publishDeploymentPolicy } from '@libs/permissions-server-ts/publish-deployment-policy';
import { refreshSecretsIntoEnv } from '@libs/secrets-server-ts/secrets';
import { wallClock } from '@pkgs/clock-shared-ts/wall';
import { createScriptSecretStore } from '@pkgs/secret-store-shared-ts/create-script-secret-store';
import { createPgPool } from '@pkgs/sql-client-postgres-server-ts/connect';

const env = secretsEnv(process.env['SECRETS_ENV']?.trim() || LOCAL_SECRETS_ENV);
await refreshSecretsIntoEnv();
const secrets = createScriptSecretStore();
const url = (await secrets.getRequired('DATABASE_URL')).readSecretValue();
if (!isProductionEnv(env))
  await assertNonProdDatabaseUrlForTooling(url, PRODUCTION_ENV_NAMES, {
    surface: 'publish-permission-policy',
    secretsEnv: env.env,
  });
const { pool, sqlClient } = createPgPool({
  connectionString: url,
  dbScope: appPostgresDbScope(),
  max: 1,
});
try {
  await publishDeploymentPolicy(
    sqlClient,
    wallClock,
    null,
    ENV_FILES[env.env]?.worker.admin_account_ids ?? []
  );
} finally {
  await pool.end();
}
