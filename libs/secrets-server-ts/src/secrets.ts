// @io-wall-ok environment
import { activeSecretsEnv } from '@libs/secrets-shared-ts/secret';
import { SECRETS } from './registry';
import { exportSecretsMapLive, fetchSecret } from './secrets-io';

export async function loadSecretsIntoEnv(): Promise<
  Array<{
    env: string;
    set: boolean;
    optional: boolean;
  }>
> {
  const results: Array<{ env: string; set: boolean; optional: boolean }> = [];

  for (const entry of SECRETS) {
    const { name, optional } = entry;

    const existing = process.env[name];
    if (typeof existing === 'string' && existing.trim().length > 0) {
      results.push({ env: name, set: true, optional });
      continue;
    }

    try {
      const value = (await fetchSecret(name)).trim();
      process.env[name] = value;
      results.push({ env: name, set: value.length > 0, optional });
    } catch {
      results.push({ env: name, set: false, optional });
    }
  }

  return results;
}

export async function refreshSecretsIntoEnv(): Promise<void> {
  const live = await exportSecretsMapLive(activeSecretsEnv().env);
  for (const { name } of SECRETS) {
    const value = live.get(name)?.trim() ?? '';
    if (value.length > 0) process.env[name] = value;
  }
}
