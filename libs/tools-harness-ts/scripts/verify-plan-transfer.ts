// @io-wall-ok clock filesystem process
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import { present } from '@pkgs/assert-root-shared-ts/present';
import {
  arrayOf,
  isBoolean,
  isRecord,
  isString,
  parseJson,
  recordOf,
} from './json-narrow';

const DIRECTORY = join(import.meta.dirname, '../../../.cache/verify-ci');
const FILES = [
  'plan.json',
  'planning.json',
  'context.json',
  'profile.json',
  'audit.json',
] as const;

type TaskRef = { readonly taskId: string };
type ShardOfTasks = { readonly tasks: readonly TaskRef[] };
type ShardOfIds = { readonly tasks: readonly string[] };
type ShardedPlan = { readonly shards: readonly ShardOfTasks[] };
type IdShardedPlan = {
  readonly tasks: readonly TaskRef[];
  readonly shards: readonly ShardOfIds[];
};
type DeployableTask = { readonly hit: boolean; readonly taskId: string };
type DeployablePlan = {
  readonly shards: readonly { readonly tasks: readonly DeployableTask[] }[];
};

function isTaskRef(value: unknown): value is TaskRef {
  return isRecord(value) && isString(value['taskId']);
}

function isShardOfTasks(value: unknown): value is ShardOfTasks {
  return isRecord(value) && arrayOf(isTaskRef)(value['tasks']);
}

function isShardOfIds(value: unknown): value is ShardOfIds {
  return isRecord(value) && arrayOf(isString)(value['tasks']);
}

function isDeployableTask(value: unknown): value is DeployableTask {
  return (
    isRecord(value) && isBoolean(value['hit']) && isString(value['taskId'])
  );
}

function isDeployableShard(
  value: unknown
): value is { readonly tasks: readonly DeployableTask[] } {
  return isRecord(value) && arrayOf(isDeployableTask)(value['tasks']);
}

function isDeployablePlan(value: unknown): value is DeployablePlan {
  return isRecord(value) && arrayOf(isDeployableShard)(value['shards']);
}

export function encodePlan(files: Readonly<Record<string, string>>): string {
  const compact = { ...files };
  if (compact['plan.json']) {
    const plan: unknown = JSON.parse(compact['plan.json']);
    if (isRecord(plan) && plan['shards']) {
      if (!isShardedPlan(plan)) throw new TypeError('Malformed plan shards');
      compact['plan.json'] = JSON.stringify({
        ...plan,
        shards: plan.shards.map((shard) => ({
          ...shard,
          tasks: shard.tasks.map((task) => task.taskId),
        })),
      });
    }
  }
  return gzipSync(JSON.stringify(compact), { level: 9 }).toString('base64');
}

function isShardedPlan(value: unknown): value is ShardedPlan {
  return isRecord(value) && arrayOf(isShardOfTasks)(value['shards']);
}

function isIdShardedPlan(value: unknown): value is IdShardedPlan {
  return (
    isRecord(value) &&
    arrayOf(isTaskRef)(value['tasks']) &&
    arrayOf(isShardOfIds)(value['shards'])
  );
}

function restoreShards(plan: IdShardedPlan): readonly unknown[] {
  const tasks = new Map(plan.tasks.map((task) => [task.taskId, task] as const));
  return plan.shards.map((shard) => ({
    ...shard,
    tasks: shard.tasks.map((id) => {
      const task = tasks.get(id);
      if (!task) throw new Error(`Unknown transported task: ${id}`);
      return task;
    }),
  }));
}

export function decodePlan(payload: string): Record<string, string> {
  const decoded = parseJson(
    gunzipSync(Buffer.from(payload, 'base64')).toString(),
    recordOf(isString),
    'transported plan files'
  );
  const files: Record<string, string> = { ...decoded };
  if (files['plan.json']) {
    const plan: unknown = JSON.parse(files['plan.json']);
    if (isRecord(plan) && plan['shards']) {
      if (!isIdShardedPlan(plan))
        throw new TypeError('Malformed transported plan shards');
      files['plan.json'] = JSON.stringify({
        ...plan,
        shards: restoreShards(plan),
      });
    }
  }
  return files;
}

export function deploymentTools(
  tasks: readonly { readonly hit: boolean; readonly taskId: string }[]
): string {
  const tools = new Set(['bun', 'node']);
  const byTask: Readonly<Record<string, readonly string[]>> = {
    '@libs/tools-harness-ts#verify:actionlint': ['actionlint'],
    '@libs/tools-harness-ts#verify:secrets': ['gitleaks'],
    '@libs/tools-harness-ts#verify:workflow-security': ['zizmor'],
    '@libs/infra-server-ts#verify:repository-policy': ['opentofu', 'conftest'],
    '@libs/infra-server-ts#test': ['opentofu', 'conftest'],
    '@libs/tools-harness-ts#verify:rebrand': ['opentofu', 'conftest'],
    '@pkgs/auth-root-harness-ts#test': ['java', 'http:alloy', 'http:apalache'],
    '@pkgs/alloy-server-ts#test': ['java', 'http:alloy'],
    '@pkgs/room-formal-harness-ts#test': [
      'java',
      'http:alloy',
      'http:apalache',
      'http:lean',
    ],
    '@pkgs/db-schema-root-harness-ts#test': [
      'java',
      'http:apalache',
      'http:lean',
    ],
    '@pkgs/sync-engine-harness-ts#test': ['java', 'http:apalache', 'http:lean'],
    '@pkgs/db-indexes-formal-harness-ts#test': [
      'java',
      'http:apalache',
      'http:lean',
    ],
    '@libs/game-session-formal-harness-ts#test': [
      'java',
      'http:apalache',
      'http:lean',
    ],
    '@pkgs/matchmaking-formal-harness-ts#test': [
      'java',
      'http:apalache',
      'http:lean',
    ],
    '@pkgs/outbox-formal-harness-ts#test': [
      'java',
      'http:apalache',
      'http:lean',
    ],
    '@pkgs/quint-server-ts#test': ['java', 'http:apalache'],
    '@libs/billing-harness-ts#test': ['java', 'http:apalache'],
    '//#task:verify:coverage': ['java', 'http:apalache', 'http:lean'],
  };
  for (const { hit, taskId } of tasks) {
    if (hit) continue;
    for (const tool of byTask[taskId] ?? []) tools.add(tool);
  }
  return [...tools].sort().join(' ');
}

export function packPlan(): string {
  const files = Object.fromEntries(
    FILES.map((name) => [name, readFileSync(join(DIRECTORY, name), 'utf8')])
  );
  const plan = parseJson(
    present(files['plan.json'], "files['plan.json']"),
    isDeployablePlan,
    'plan.json'
  );
  files['deployment-tools'] = JSON.stringify(
    plan.shards.map((shard) => deploymentTools(shard.tasks))
  );
  return encodePlan(files);
}

export function restorePlan(payload: string): void {
  const files = decodePlan(payload);
  mkdirSync(DIRECTORY, { recursive: true });
  for (const name of FILES)
    writeFileSync(join(DIRECTORY, name), present(files[name], 'files[name]'));
}

if (import.meta.main) {
  const started = process.hrtime.bigint();
  if (process.argv[2] === '--export') {
    const payload = packPlan();
    process.stdout.write(
      `Execution plan: ${payload.length} compressed transport bytes\n`
    );
    writeFileSync(join(DIRECTORY, 'plan.payload'), payload);
  } else {
    restorePlan(readFileSync(join(DIRECTORY, 'plan.payload'), 'utf8'));
  }
  process.stdout.write(
    `Plan transfer: ${(Number(process.hrtime.bigint() - started) / 1e6).toFixed(1)}ms\n`
  );
}
