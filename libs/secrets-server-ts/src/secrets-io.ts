import { cliClock } from '@libs/secrets-shared-ts/cli-io';
import { activeEnvFile } from '@libs/secrets-shared-ts/secret';
import { createRepoTreeObjectStore } from '@pkgs/object-store-node-fs-server-ts/repo-tree-store';
import { createSecretAdminStore } from '@pkgs/secret-provider-server-ts/create-secret-admin-store';
import { readSecretsCacheMap } from '@pkgs/secret-provider-shared-ts/local-secrets-cache';
import type { SecretAdminStore } from '@pkgs/secret-store-shared-ts/admin-interface';
import { REPO_ROOT } from './paths';

type LazyAdminStore = {
  get(): Promise<SecretAdminStore>;
  reset(): void;
};

function createLazyAdminStore(): LazyAdminStore {
  let promise: Promise<SecretAdminStore> | null = null;
  return {
    get(): Promise<SecretAdminStore> {
      if (promise === null) {
        promise = createSecretAdminStore({
          repoRoot: REPO_ROOT,
          configStore: createRepoTreeObjectStore({ rootDir: REPO_ROOT }),
          clock: cliClock,
        });
      }
      return promise;
    },
    reset(): void {
      promise = null;
    },
  };
}

const adminStore = createLazyAdminStore();

function getAdminStore(): Promise<SecretAdminStore> {
  return adminStore.get();
}

export function _resetSecretAdminStoreForTesting(): void {
  adminStore.reset();
}

export async function fetchSecret(name: string): Promise<string> {
  return (await getAdminStore()).fetchSecret(name);
}

export async function secretExists(name: string): Promise<boolean> {
  return (await getAdminStore()).secretExists(name);
}

export async function setSecret(name: string, value: string): Promise<void> {
  await (await getAdminStore()).setSecret(name, value);
}

export async function deleteSecret(name: string): Promise<void> {
  await (await getAdminStore()).deleteSecret(name);
}

export async function deleteSecretIn(env: string, name: string): Promise<void> {
  await (await getAdminStore()).deleteSecret(name, env);
}

export async function fetchSecretFrom(
  env: string,
  name: string
): Promise<string> {
  return (await getAdminStore()).fetchSecret(name, env);
}

export async function setSecretIn(
  env: string,
  name: string,
  value: string
): Promise<void> {
  await (await getAdminStore()).setSecret(name, value, env);
}

async function readCachedSecretsMap(
  env: string
): Promise<ReadonlyMap<string, string> | null> {
  const store = createRepoTreeObjectStore({ rootDir: REPO_ROOT });
  return readSecretsCacheMap(store, env);
}

export async function exportSecretsMapLive(
  envOverride?: string
): Promise<ReadonlyMap<string, string>> {
  return (await getAdminStore()).exportSecrets(envOverride);
}

export async function exportSecretsMap(
  envOverride?: string
): Promise<ReadonlyMap<string, string>> {
  const env = envOverride ?? activeEnvFile().env;
  const cached = await readCachedSecretsMap(env);
  if (cached !== null) return cached;
  return exportSecretsMapLive(envOverride);
}

export async function exportOwnSecretsLive(
  env: string
): Promise<ReadonlyMap<string, string>> {
  return (await getAdminStore()).exportOwnSecrets(env);
}

export async function listSecretNames(
  envOverride?: string
): Promise<ReadonlyArray<string>> {
  return [...(await exportSecretsMap(envOverride)).keys()];
}

export async function listSecretNamesLive(
  envOverride?: string
): Promise<ReadonlyArray<string>> {
  return [...(await exportSecretsMapLive(envOverride)).keys()];
}
