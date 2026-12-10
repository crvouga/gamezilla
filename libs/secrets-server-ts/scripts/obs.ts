// @io-wall-ok process environment
import { PRODUCTION_ENV_NAMES, secretsEnv } from '@libs/infra-shared-ts/envs';
import { exportSecretsMap } from '@libs/secrets-server-ts/secrets-io';
import {
  fillUnsetEnv,
  OBS_QUERY_KEYS,
  PLATFORM_QUERY_KEYS,
  productionQueryRequested,
  takeEnvFlag,
} from '@libs/secrets-shared-ts/obs-query-env';

async function loadQueryCredentials(
  argv: readonly string[],
  named: string | undefined
): Promise<void> {
  if (!productionQueryRequested(argv)) return;
  const env = named ?? PRODUCTION_ENV_NAMES[0];
  if (env === undefined) return;
  process.env['OBS_DEPLOYMENT_ENVIRONMENT'] = env;
  const keys = argv[0] === 'platform' ? PLATFORM_QUERY_KEYS : OBS_QUERY_KEYS;
  if (named !== undefined) for (const key of keys) delete process.env[key];
  try {
    const values = await exportSecretsMap(env);
    fillUnsetEnv(process.env, values, keys);
  } catch {
    process.stderr.write(
      `obs: ${env} query credentials were not loaded; continuing with the environment already set\n`
    );
  }
}

const { env: named, argv } = takeEnvFlag(process.argv.slice(2));
if (named !== undefined) {
  try {
    secretsEnv(named);
  } catch (error) {
    process.stderr.write(
      `obs: --env ${named}: ${error instanceof Error ? error.message : String(error)}\n`
    );
    process.exit(2);
  }
}
process.argv = [...process.argv.slice(0, 2), ...argv];
await loadQueryCredentials(argv, named);
await import('@pkgs/observability-cli-server-ts/cli-io');
