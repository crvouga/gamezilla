import { expect } from 'bun:test';
import { exportSecretsMapLive } from '@libs/secrets-server-ts/secrets-io';
import type { LiveWorld } from './live-world';

const STORED = 'stored-secrets';

export async function liveSecrets(
  w: LiveWorld
): Promise<ReadonlyMap<string, string>> {
  const memo: unknown = w.memo.get(STORED);
  if (memo instanceof Map) return memo;
  const exported = await exportSecretsMapLive(w.env.env);
  expect(exported.size).toBeGreaterThan(0);
  w.memo.set(STORED, exported);
  return exported;
}

export async function liveSecretOrEmpty(
  w: LiveWorld,
  name: string
): Promise<string> {
  return (await liveSecrets(w)).get(name)?.trim() ?? '';
}

export async function liveSecret(w: LiveWorld, name: string): Promise<string> {
  const value = await liveSecretOrEmpty(w, name);
  if (value.length === 0) {
    throw new Error(`${name} is missing from ${w.env.env}'s secrets`);
  }
  return value;
}
