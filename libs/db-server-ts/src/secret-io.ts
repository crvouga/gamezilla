import { join } from 'node:path';
import { cliClock } from '@libs/db-shared-ts/cli-io';
import { createRepoTreeObjectStore } from '@pkgs/object-store-node-fs-server-ts/repo-tree-store';
import { createSecretAdminStore } from '@pkgs/secret-provider-server-ts/create-secret-admin-store';
import type { SecretAdminStore } from '@pkgs/secret-store-shared-ts/admin-interface';

const REPO_ROOT = join(import.meta.dirname, '..', '..', '..');

function createAdminStoreProvider(): () => Promise<SecretAdminStore> {
  let adminStorePromise: Promise<SecretAdminStore> | null = null;

  return () => {
    if (adminStorePromise === null) {
      adminStorePromise = createSecretAdminStore({
        repoRoot: REPO_ROOT,
        configStore: createRepoTreeObjectStore({ rootDir: REPO_ROOT }),
        clock: cliClock,
      });
    }
    return adminStorePromise;
  };
}

const getAdminStore = createAdminStoreProvider();

export async function fetchSecret(name: string): Promise<string> {
  return (await getAdminStore()).fetchSecret(name);
}

export async function fetchSecretFrom(
  env: string,
  name: string
): Promise<string> {
  return (await getAdminStore()).fetchSecret(name, env);
}
