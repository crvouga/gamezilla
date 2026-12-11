import type { ApiWorkerEnv } from '@libs/app-root-shared-ts/env';
import { NAMESPACE } from '@libs/product-identity-shared-ts/product-identity';
import type { HttpClient } from '@pkgs/http-client-shared-ts/types';
import type { ObjectStore } from '@pkgs/object-store-root-shared-ts/interface';

export async function retainedAssetStore(
  env: ApiWorkerEnv,
  http: HttpClient
): Promise<ObjectStore | null> {
  const {
    S3_ACCESS_KEY_ID: accessKeyId,
    S3_SECRET_ACCESS_KEY: secretAccessKey,
    S3_BUCKET: bucket,
    S3_ENDPOINT: endpoint,
    S3_REGION: region,
  } = env;
  if (!accessKeyId || !secretAccessKey || !bucket || !endpoint || !region)
    return null;
  const { createS3ObjectStore } = await import(
    '@pkgs/object-store-s3-server-ts/impl-s3'
  );
  return createS3ObjectStore({
    accessKeyId,
    secretAccessKey,
    bucket,
    endpoint,
    region,
    rootPrefix: `${NAMESPACE}/release-assets/`,
    http,
  });
}
