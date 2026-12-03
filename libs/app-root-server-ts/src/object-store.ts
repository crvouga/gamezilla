import { appObjectStoreRootPrefix } from '@libs/db-shared-ts/scope';
import type { HttpClient } from '@pkgs/http-client-shared-ts/types';
import { createLogger } from '@pkgs/logger-shared-ts/logger';
import { ObjectStoreImplInMemory } from '@pkgs/object-store-root-shared-ts/impl-in-memory';
import type { ObjectStore } from '@pkgs/object-store-root-shared-ts/interface';
import { createS3ObjectStore } from '@pkgs/object-store-s3-server-ts/impl-s3';
import { S3SecretName } from '@pkgs/object-store-s3-shared-ts/s3-config';
import type { SecretStore } from '@pkgs/secret-store-shared-ts/interface';
import { createSharedDataStore } from './shared-data-store';
import { SharedObjectStore } from './shared-object-store';

const S3_SECRET_NAMES = [
  S3SecretName.accessKeyId,
  S3SecretName.secretAccessKey,
  S3SecretName.bucket,
  S3SecretName.endpoint,
  S3SecretName.region,
] as const;

export type CreateApiObjectStoreOptions = {
  readonly secretsEnv?: string | null;
  readonly now: () => number;
  readonly http: HttpClient;
  readonly requireCredentials?: boolean;
};

export async function createApiObjectStore(
  secretStore: SecretStore,
  options: CreateApiObjectStoreOptions
): Promise<ObjectStore> {
  return new SharedObjectStore(
    await createEnvironmentObjectStore(secretStore, options),
    await createSharedDataStore(secretStore, options.http)
  );
}

async function createEnvironmentObjectStore(
  secretStore: SecretStore,
  options: CreateApiObjectStoreOptions
): Promise<ObjectStore> {
  const log = createLogger({ name: 'api-object-store', now: options.now });
  const secrets = await secretStore.getOptionalMany(S3_SECRET_NAMES);
  const missing = S3_SECRET_NAMES.filter((name) => secrets[name] === null);

  if (missing.length > 0) {
    if (options.requireCredentials === true) {
      throw new Error(
        `S3 credentials required but missing: ${missing.join(', ')}. ` +
          'Run under `bun run libs/secrets-server-ts/scripts/secrets-run.ts` with SECRETS_ENV=dev.'
      );
    }
    log.warn('S3 credentials missing — using in-memory object store', {
      missing,
    });
    return new ObjectStoreImplInMemory();
  }

  return createS3ObjectStore({
    accessKeyId: secrets[S3SecretName.accessKeyId]!.readSecretValue(),
    secretAccessKey: secrets[S3SecretName.secretAccessKey]!.readSecretValue(),
    bucket: secrets[S3SecretName.bucket]!.readSecretValue(),
    endpoint: secrets[S3SecretName.endpoint]!.readSecretValue(),
    region: secrets[S3SecretName.region]!.readSecretValue(),
    rootPrefix: appObjectStoreRootPrefix(),
    http: options.http,
  });
}
