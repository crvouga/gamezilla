import {
  CopyObjectCommand,
  DeleteObjectCommand,
  ListObjectsV2Command,
  S3Client,
} from '@aws-sdk/client-s3';
import { envFile } from '@libs/infra-shared-ts/envs';
import { GLOBAL } from '@libs/infra-shared-ts/global';
import { envResourceNames } from '@libs/infra-shared-ts/naming';
import {
  backupHoldsRenamedDatabase,
  lacksProductionBranch,
  parseTofuState,
  restoreRenamedDatabase,
  type TofuState,
} from '@libs/infra-shared-ts/renamed-database-state';
import {
  initArgs,
  statePullArgs,
  statePushFromStdinArgs,
  type Target,
  type TofuPaths,
} from '@libs/infra-shared-ts/tofu-command';
import { backupState } from './state-backup';
import { writeLine } from './stdout-line';
import { fail, spawnTool, tofuInit } from './tofu-process';

type Context = {
  readonly paths: TofuPaths;
  readonly target: Target;
  readonly env: Record<string, string>;
};

const BACKUPS_SEARCHED = 20;

function stateBucket(env: Readonly<Record<string, string>>): S3Client {
  return new S3Client({
    region: 'auto',
    endpoint: `https://${GLOBAL.state.account_id}.r2.cloudflarestorage.com`,
    forcePathStyle: true,
    credentials: {
      accessKeyId: env['AWS_ACCESS_KEY_ID'] ?? '',
      secretAccessKey: env['AWS_SECRET_ACCESS_KEY'] ?? '',
    },
  });
}

async function init(context: Context, stateKey?: string): Promise<void> {
  const args = [
    ...initArgs(context.paths, context.target),
    ...(stateKey === undefined ? [] : [`-backend-config=key=${stateKey}`]),
  ];
  if ((await tofuInit(args, context.env)) !== 0)
    fail(`${context.target.stack}: tofu init failed`);
}

function pull(context: Context): TofuState | undefined {
  const result = spawnTool(
    'tofu',
    statePullArgs(context.paths, context.target),
    { env: context.env, capture: true }
  );
  if (result.status !== 0)
    fail(`${context.target.stack}: tofu state pull failed: ${result.stderr}`);
  return result.stdout.trim() === ''
    ? undefined
    : parseTofuState(result.stdout);
}

function push(context: Context, state: TofuState): void {
  const result = spawnTool(
    'tofu',
    statePushFromStdinArgs(context.paths, context.target),
    { env: context.env, stdin: JSON.stringify(state), capture: true }
  );
  if (result.status !== 0)
    fail(`${context.target.stack}: tofu state push failed: ${result.stderr}`);
}

async function backupKeys(
  client: S3Client,
  scope: string
): Promise<readonly string[]> {
  const listed = await client.send(
    new ListObjectsV2Command({
      Bucket: GLOBAL.state.bucket,
      Prefix: `backups/foundation/${scope}/`,
    })
  );
  return (listed.Contents ?? [])
    .flatMap((object) => (object.Key === undefined ? [] : [object.Key]))
    .sort()
    .reverse()
    .slice(0, BACKUPS_SEARCHED);
}

async function readBackup(
  context: Context,
  client: S3Client,
  key: string
): Promise<TofuState | undefined> {
  const scratch = `repair/foundation/${context.target.env ?? 'global'}.tfstate`;
  const bucket = GLOBAL.state.bucket;
  await client.send(
    new CopyObjectCommand({
      Bucket: bucket,
      Key: scratch,
      CopySource: `${bucket}/${key}`,
    })
  );
  try {
    await init(context, scratch);
    return pull(context);
  } finally {
    await client.send(
      new DeleteObjectCommand({ Bucket: bucket, Key: scratch })
    );
    await init(context);
  }
}

async function findBackup(
  context: Context,
  database: string
): Promise<TofuState | undefined> {
  const client = stateBucket(context.env);
  for (const key of await backupKeys(client, context.target.env ?? 'global')) {
    const backup = await readBackup(context, client, key);
    if (backup !== undefined && backupHoldsRenamedDatabase(backup, database)) {
      writeLine(`[infra] foundation: restoring database state from ${key}`);
      return backup;
    }
  }
  return undefined;
}

export async function repairRenamedDatabaseState(
  context: Context & { readonly apply: boolean }
): Promise<void> {
  const { target } = context;
  if (target.stack !== 'foundation' || target.env === null || !context.apply)
    return;
  const env = envFile(target.env);
  if (env.protection !== 'production') return;
  await init(context);
  const current = pull(context);
  if (current === undefined || !lacksProductionBranch(current)) return;
  const database = envResourceNames(env).database;
  const backup = await findBackup(context, database);
  if (backup === undefined) return;
  await backupState(context);
  push(context, restoreRenamedDatabase({ current, backup, database }));
  writeLine(
    `[infra] foundation: PlanetScale branch and roles now tracked under ${database}`
  );
}
