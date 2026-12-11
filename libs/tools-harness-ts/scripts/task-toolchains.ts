// @io-wall-ok process
import { join } from 'node:path';
import { capture } from '@pkgs/os-server-ts/command';

export type TaskToolchain = {
  readonly taskId: string;
  readonly directory: string;
  readonly tools: readonly string[];
};

export const TASK_TOOLCHAINS: readonly TaskToolchain[] = [
  {
    taskId: '//#task:verify:coverage',
    directory: '.',
    tools: ['http:lean', 'http:apalache', 'java'],
  },
  {
    taskId: '@pkgs/db-schema-root-harness-ts#test',
    directory: 'pkgs/db-schema-root-harness-ts',
    tools: ['http:lean', 'http:apalache', 'java'],
  },
  {
    taskId: '@pkgs/db-schema-root-harness-ts#formal-nightly',
    directory: 'pkgs/db-schema-root-harness-ts',
    tools: ['http:apalache', 'java'],
  },
  {
    taskId: '@pkgs/db-indexes-formal-harness-ts#test',
    directory: 'pkgs/db-indexes-formal-harness-ts',
    tools: ['http:lean', 'http:apalache', 'java'],
  },
  {
    taskId: '@pkgs/db-indexes-formal-harness-ts#formal-nightly',
    directory: 'pkgs/db-indexes-formal-harness-ts',
    tools: ['http:apalache', 'java'],
  },
  {
    taskId: '@libs/game-session-formal-harness-ts#test',
    directory: 'libs/game-session-formal-harness-ts',
    tools: ['http:lean', 'http:apalache', 'java'],
  },
  {
    taskId: '@pkgs/matchmaking-formal-harness-ts#test',
    directory: 'pkgs/matchmaking-formal-harness-ts',
    tools: ['http:lean', 'http:apalache', 'java'],
  },
  {
    taskId: '@pkgs/outbox-formal-harness-ts#test',
    directory: 'pkgs/outbox-formal-harness-ts',
    tools: ['http:lean', 'http:apalache', 'java'],
  },
  {
    taskId: '@pkgs/room-formal-harness-ts#test',
    directory: 'pkgs/room-formal-harness-ts',
    tools: ['http:lean', 'http:apalache', 'java'],
  },
  {
    taskId: '@pkgs/room-formal-harness-ts#formal-nightly',
    directory: 'pkgs/room-formal-harness-ts',
    tools: ['http:apalache', 'java'],
  },
  {
    taskId: '@pkgs/sync-engine-harness-ts#test',
    directory: '.',
    tools: ['http:lean', 'http:apalache', 'java'],
  },
  {
    taskId: '@pkgs/sync-engine-harness-ts#formal-nightly',
    directory: '.',
    tools: ['http:apalache', 'java'],
  },
  {
    taskId: '@pkgs/quint-server-ts#test',
    directory: '.',
    tools: ['http:apalache', 'java'],
  },
  {
    taskId: '@libs/billing-harness-ts#test',
    directory: '.',
    tools: ['http:apalache', 'java'],
  },
  {
    taskId: '@libs/billing-harness-ts#formal-nightly',
    directory: '.',
    tools: ['http:apalache', 'java'],
  },
];

export function toolchainsFor(
  taskIds: readonly string[]
): readonly TaskToolchain[] {
  return TASK_TOOLCHAINS.filter((entry) => taskIds.includes(entry.taskId));
}

export function installTaskToolchains(
  taskIds: readonly string[],
  root: string
): void {
  for (const entry of toolchainsFor(taskIds)) {
    const result = capture('mise', ['install', '--yes', ...entry.tools], {
      cwd: join(root, entry.directory),
    });
    if (result.status !== 0) {
      throw new Error(
        `task toolchain for ${entry.taskId} did not install:\n${result.stdout}${result.stderr}`
      );
    }
    process.stdout.write(
      `turbo-ci-run: installed ${entry.tools.join(', ')} for ${entry.taskId}\n`
    );
  }
}
