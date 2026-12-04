// @io-wall-ok clock

import {
  CopyObjectCommand,
  HeadObjectCommand,
  NotFound,
  S3Client,
} from '@aws-sdk/client-s3';
import { GLOBAL } from '@libs/infra-shared-ts/global';
import type { Target } from '@libs/infra-shared-ts/tofu-command';
import { writeLine } from './stdout-line';

export async function backupState(input: {
  readonly target: Target;
  readonly env: Readonly<Record<string, string>>;
}): Promise<void> {
  const { target, env } = input;
  const scope = target.env ?? 'global';
  const client = new S3Client({
    region: 'auto',
    endpoint: `https://${GLOBAL.state.account_id}.r2.cloudflarestorage.com`,
    forcePathStyle: true,
    credentials: {
      accessKeyId: env['AWS_ACCESS_KEY_ID'] ?? '',
      secretAccessKey: env['AWS_SECRET_ACCESS_KEY'] ?? '',
    },
  });
  const bucket = GLOBAL.state.bucket;
  const key = `${target.stack}/${scope}.tfstate`;
  try {
    await client.send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
  } catch (error) {
    if (error instanceof NotFound) {
      writeLine(`[infra] ${key}: no state yet, nothing to back up`);
      return;
    }
    throw error;
  }
  const stamp = new Date().toISOString().replaceAll(':', '-');
  const backupKey = `backups/${target.stack}/${scope}/${stamp}.tfstate`;
  await client.send(
    new CopyObjectCommand({
      Bucket: bucket,
      Key: backupKey,
      CopySource: `${bucket}/${key}`,
    })
  );
  writeLine(`[infra] state backed up to ${bucket}/${backupKey}`);
}
