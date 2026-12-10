import { appObjectStoreRootPrefix } from '@libs/db-shared-ts/scope';
import { SHARED_DATA_SECRET_NAMES } from '@libs/secrets-shared-ts/shared-data-credentials';
import { present } from '@pkgs/assert-root-shared-ts/present';
import type { HttpClient } from '@pkgs/http-client-shared-ts/types';
import type { SecretStore } from '@pkgs/secret-store-shared-ts/interface';
import { lazyS3ObjectStore } from './lazy-object-store';

export async function createSharedDataStore(
  secrets: SecretStore,
  http: HttpClient
) {
  const values = await secrets.getOptionalMany(SHARED_DATA_SECRET_NAMES);
  if (SHARED_DATA_SECRET_NAMES.some((name) => values[name] === null))
    return null;
  const read = (name: (typeof SHARED_DATA_SECRET_NAMES)[number]) =>
    present(values[name], 'values[name]').readSecretValue();
  return lazyS3ObjectStore({
    bucket: read('SHARED_DATA_BUCKET'),
    endpoint: read('SHARED_DATA_ENDPOINT'),
    region: read('SHARED_DATA_REGION'),
    accessKeyId: read('SHARED_DATA_ACCESS_KEY_ID'),
    secretAccessKey: read('SHARED_DATA_SECRET_ACCESS_KEY'),
    rootPrefix: appObjectStoreRootPrefix(),
    http,
  });
}
