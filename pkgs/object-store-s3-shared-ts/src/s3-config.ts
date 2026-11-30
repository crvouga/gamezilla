import type { HttpClient } from '@pkgs/http-client-shared-ts/types';

export const S3SecretName = {
  accessKeyId: 'S3_ACCESS_KEY_ID',
  secretAccessKey: 'S3_SECRET_ACCESS_KEY',
  bucket: 'S3_BUCKET',
  endpoint: 'S3_ENDPOINT',
  region: 'S3_REGION',
} as const;

export type S3ObjectStoreConfig = {
  readonly accessKeyId: string;
  readonly secretAccessKey: string;
  readonly bucket: string;
  readonly endpoint: string;
  readonly region: string;
  readonly rootPrefix: string;
  readonly http: HttpClient;
};
