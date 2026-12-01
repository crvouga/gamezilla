// @io-wall-ok environment
import { createEnvSecretStore } from './impl-env';
import type { SecretStore } from './interface';

export function createScriptSecretStore(
  env: NodeJS.ProcessEnv = process.env
): SecretStore {
  const record: Record<string, string | undefined> = {};
  for (const [key, value] of Object.entries(env)) {
    record[key] = value;
  }
  return createEnvSecretStore(record);
}
