// @io-wall-ok clock timers filesystem process platform
import type { ChildProcess } from 'node:child_process';
import { spawn } from 'node:child_process';
import { existsSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { killProcessTree } from './kill-process-tree';
import { createRunnerResourceDiagnostics } from './runner-resource-io';
import { dryRunPlan, resolveTurboCacheDir } from './turbo-preflight';
import { resolveRunDeadlineSeconds } from './verify-budget';
import { cacheFlushStop } from './verify-cache-flush';
import type { StopReason, StreamSnapshot } from './verify-shard-diagnosis';
import { redactSecrets, taskStream } from './verify-shard-stream';
import type { VerifyPlan } from './verify-shards';

const ROOT = join(import.meta.dirname, '../../..');

export type ShardExecution = {
  readonly status: number;
  readonly stop: StopReason | null;
  readonly stream: StreamSnapshot;
};

function alarm(title: string, running: StreamSnapshot['running']): string {
  const bar = '!'.repeat(78);
  return [
    '',
    bar,
    `!!!  ${title}`,
    ...running.map(
      (task) =>
        `!!!    still running: ${task.taskId} (${task.seconds.toFixed(0)}s)`
    ),
    '!!!  A full diagnosis follows at the end of this shard.',
    bar,
    '',
  ].join('\n');
}

function spawnTurbo(
  ids: readonly string[],
  env: NodeJS.ProcessEnv,
  cold: boolean
): ChildProcess {
  return spawn(
    'turbo',
    [
      'run',
      ...ids,
      '--framework-inference=false',
      cold ? '--cache=local:rw,remote:w' : '--cache=local:rw,remote:rw',
      `--concurrency=${env['TURBO_CONCURRENCY'] ?? '16'}`,
      '--cache-workers=32',
      '--summarize',
      '--json',
      '--output-logs=full',
      env['GITHUB_WORKFLOW'] === 'Release'
        ? '--continue=never'
        : '--continue=dependencies-successful',
    ],
    {
      cwd: ROOT,
      env,
      detached: process.platform !== 'win32',
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    }
  );
}

function createTurboShutdown(child: ChildProcess) {
  return cacheFlushStop({
    signal: (signal) => {
      if (child.pid !== undefined) killProcessTree(child.pid, signal);
    },
    after: (ms, callback) => {
      const timer = setTimeout(callback, ms);
      return () => clearTimeout(timer);
    },
  });
}

function announceDeadline(
  deadline: number,
  running: StreamSnapshot['running']
): void {
  console.error(
    alarm(
      `SHARD DEADLINE EXCEEDED: ${deadline}s elapsed. STOPPING TASKS; ALLOWING CACHE UPLOADS TO FLUSH. This is a timeout, not a test failure.`,
      running
    )
  );
  console.error(
    `::error title=Verify shard out of time::The shard hit its ${deadline}s deadline and was killed. Still running: ${running.map((task) => task.taskId).join(', ') || 'nothing'}`
  );
}

function executePass(
  ids: readonly string[],
  env: NodeJS.ProcessEnv,
  tasks: VerifyPlan['tasks'],
  deadline: { readonly remaining: number; readonly total: number }
): Promise<ShardExecution> {
  const cacheDir = resolveTurboCacheDir(ROOT, env);
  const cold = env['VERIFY_CACHE_MODE'] === 'cold';
  verifyExecution(ids, tasks, env);
  const resources = createRunnerResourceDiagnostics((line) =>
    console.log(redactSecrets(line, env))
  );
  resources('start');
  const child = spawnTurbo(ids, env, cold);
  const output = taskStream(
    tasks,
    (line) => console.log(redactSecrets(line, env)),
    {
      now: () => Number(process.hrtime.bigint()) / 1e6,
      completed: (task) =>
        existsSync(join(cacheDir, `${task.hash}-meta.json`)) &&
        existsSync(join(cacheDir, `${task.hash}.tar.zst`)),
    }
  );
  createInterface({ input: child.stdout! }).on('line', output);
  createInterface({ input: child.stderr! }).on('line', (line) =>
    console.error(redactSecrets(line, env))
  );
  let timedOut = false;
  let stopReason: StopReason | null = null;
  const shutdown = createTurboShutdown(child);
  const stop = shutdown.request;
  process.on('SIGINT', shutdown.cancel);
  process.on('SIGTERM', shutdown.cancel);
  const timer = setTimeout(() => {
    timedOut = true;
    stopReason = { kind: 'shard-deadline', deadlineSeconds: deadline.total };
    announceDeadline(deadline.total, output.snapshot().running);
    resources('shard-timeout');
    stop();
  }, deadline.remaining * 1000);
  const monitor = setInterval(() => {
    if (shutdown.stopping()) return;
    const overBudget = output.tick();
    if (overBudget.length) {
      timedOut = true;
      stopReason ??= { kind: 'task-budget' };
      console.error(
        alarm(
          `TASK TIME BUDGET EXCEEDED: ${overBudget.join(', ')}. STOPPING TASKS; ALLOWING CACHE UPLOADS TO FLUSH.`,
          output.snapshot().running
        )
      );
      resources('task-timeout');
      stop();
    }
  }, 1000);
  const heartbeat = setInterval(() => {
    output.heartbeat();
    resources('heartbeat');
  }, 30_000);
  const cleanup = () => {
    shutdown.dispose();
    clearTimeout(timer);
    clearInterval(monitor);
    clearInterval(heartbeat);
    process.off('SIGINT', shutdown.cancel);
    process.off('SIGTERM', shutdown.cancel);
    output.tick();
  };
  return new Promise((resolve) => {
    child.on('error', (error) => {
      console.error(error);
      cleanup();
      resolve({ status: 1, stop: stopReason, stream: output.snapshot() });
    });
    child.on('close', (code) => {
      cleanup();
      resolve({
        status: shutdown.cancelled() ? 130 : timedOut ? 124 : (code ?? 1),
        stop: stopReason,
        stream: output.snapshot(),
      });
    });
  });
}

export function tasksAfterSettled(
  ids: readonly string[],
  tasks: VerifyPlan['tasks'],
  settled: readonly string[]
): string[] {
  const dependencies = new Map(
    tasks.map((task) => [task.taskId, task.dependencies])
  );
  const killed = new Set(settled);
  const reaches = new Map<string, boolean>();
  const needsKilled = (id: string, path: ReadonlySet<string>): boolean => {
    const known = reaches.get(id);
    if (known !== undefined) return known;
    if (killed.has(id)) return true;
    if (path.has(id)) return false;
    const next = new Set(path).add(id);
    const result = (dependencies.get(id) ?? []).some((dependency) =>
      needsKilled(dependency, next)
    );
    reaches.set(id, result);
    return result;
  };
  return ids.filter((id) => !needsKilled(id, new Set()));
}

const LEFTOVER_PASS_MIN_SECONDS = 30;

export async function executeShard(
  ids: readonly string[],
  env: NodeJS.ProcessEnv,
  tasks: VerifyPlan['tasks']
): Promise<ShardExecution> {
  const cacheDir = resolveTurboCacheDir(ROOT, env);
  if (env['VERIFY_CACHE_MODE'] === 'cold')
    for (const task of tasks.filter((task) => ids.includes(task.taskId)))
      for (const suffix of ['.tar.zst', '-meta.json'])
        rmSync(join(cacheDir, `${task.hash}${suffix}`), { force: true });
  const deadline = resolveRunDeadlineSeconds(env, {
    slowRunner: true,
  });
  const started = process.hrtime.bigint();
  const elapsed = () => Number(process.hrtime.bigint() - started) / 1e9;
  const finished = new Map<string, StreamSnapshot['finished'][number]>();
  const failed = new Map<string, StreamSnapshot['failed'][number]>();
  const overBudget = new Map<string, StreamSnapshot['overBudget'][number]>();
  let pending = [...ids];
  let budgetKilled = false;
  for (;;) {
    const pass = await executePass(pending, env, tasks, {
      remaining: deadline - elapsed(),
      total: deadline,
    });
    for (const task of pass.stream.finished) finished.set(task.taskId, task);
    for (const task of pass.stream.failed) failed.set(task.taskId, task);
    for (const task of pass.stream.overBudget)
      overBudget.set(task.taskId, task);
    budgetKilled ||= pass.stop?.kind === 'task-budget';
    const next =
      env['GITHUB_WORKFLOW'] !== 'Release' &&
      pass.stop?.kind === 'task-budget' &&
      pass.status !== 130
        ? tasksAfterSettled(pending, tasks, [
            ...overBudget.keys(),
            ...failed.keys(),
          ])
        : [];
    if (next.length === 0 || deadline - elapsed() < LEFTOVER_PASS_MIN_SECONDS)
      return {
        status: budgetKilled && pass.status === 0 ? 124 : pass.status,
        stop: pass.stop ?? (budgetKilled ? { kind: 'task-budget' } : null),
        stream: {
          running: pass.stream.running,
          finished: [...finished.values()],
          failed: [...failed.values()],
          overBudget: [...overBudget.values()],
        },
      };
    console.error(
      `Continuing the shard past ${[...overBudget.keys()].join(', ')}: ${next.length} task(s) can still pass and be cached. The shard stays red.`
    );
    pending = next;
  }
}

function verifyExecution(
  ids: readonly string[],
  tasks: VerifyPlan['tasks'],
  env: NodeJS.ProcessEnv
): void {
  const dry = dryRunPlan(
    ['run', ...ids, '--framework-inference=false', '--cache=local:rw'],
    ROOT,
    env
  );
  const expected = new Map(tasks.map((task) => [task.taskId, task]));
  for (const task of dry.tasks) {
    const planned = expected.get(task.taskId);
    if (!planned)
      throw new Error(
        `Task missing from shard assignment: ${task.taskId}; compare the planned dependency closure`
      );
    if (planned.hash !== task.hash)
      throw new Error(
        `Task hash changed since planning: ${task.taskId}; compare inputs, declared env and platform key`
      );
    if (!ids.includes(task.taskId) && !task.hit)
      throw new Error(
        `Prerequisite cache missing: ${task.taskId}; refusing to execute outside assignment`
      );
  }
}
