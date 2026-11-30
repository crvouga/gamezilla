import dev from '../tofu/envs/dev.tfvars.json';
import prd from '../tofu/envs/prd.tfvars.json';
import type { EnvFile } from './env-file';
import { parseEnvFile, productionEnvNames } from './env-file';

export const ENV_SOURCES: Readonly<Record<string, unknown>> = { dev, prd };

export const ENV_FILES: Readonly<Record<string, EnvFile>> = Object.fromEntries(
  Object.entries(ENV_SOURCES).map(([name, source]) => [
    name,
    parseEnvFile(source, `tofu/envs/${name}.tfvars.json`),
  ])
);

export function envFile(name: string): EnvFile {
  const file = ENV_FILES[name];
  if (file === undefined) {
    throw new Error(
      `No environment "${name}" (known: ${Object.keys(ENV_FILES).join(', ')})`
    );
  }
  return file;
}

export const PRODUCTION_ENV_NAMES: readonly string[] = productionEnvNames(
  Object.values(ENV_FILES)
);
