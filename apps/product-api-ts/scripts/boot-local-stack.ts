// @io-wall-ok process
import { startMockingbirdPostgres } from '@pkgs/postgres-mockingbird-server-ts/start';
import {
  S3_ACCESS_KEY_ID,
  S3_BUCKET,
  S3_REGION,
  S3_SECRET_ACCESS_KEY,
  startS3Server,
} from '@pkgs/s3-server-ts/s3-server';

import { runLocalMigrate } from './run-local-postgres-migrate';
import { runLocalSeed } from './run-local-postgres-seed';

export type LocalStackHandle = {
  readonly s3: Readonly<Record<string, string>>;
  stop(): Promise<void>;
};

export type BootLocalStackOptions = {
  readonly skipPostgres?: boolean | undefined;
};

export async function bootLocalStack(
  options?: BootLocalStackOptions
): Promise<LocalStackHandle> {
  const postgres = options?.skipPostgres
    ? null
    : await startMockingbirdPostgres();
  const s3 = await startS3Server();
  if (postgres !== null) {
    await runLocalMigrate();
    await runLocalSeed();
  }
  return {
    s3: {
      S3_ACCESS_KEY_ID,
      S3_SECRET_ACCESS_KEY,
      S3_BUCKET,
      S3_ENDPOINT: s3.endpoint,
      S3_REGION,
    },
    async stop() {
      await s3.stop();
      await postgres?.stop();
    },
  };
}

if (import.meta.main) {
  const handle = await bootLocalStack();
  process.stdout.write('[stack] ready (Ctrl-C to stop)\n');
  const stop = () => {
    void handle.stop().then(() => process.exit(0));
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
  await new Promise<void>(() => {});
}
