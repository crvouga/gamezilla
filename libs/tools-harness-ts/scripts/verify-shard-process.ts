// @io-wall-ok clock timers filesystem process platform
import type { ChildProcess } from 'node:child_process';
import { spawn } from 'node:child_process';
import { existsSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { killProcessTree } from './kill-process-tree';
import { createRunnerResourceDiagnostics } from './runner-resource-io';
import { dryRunPlan, resolveTurboCacheDir } from './turbo-preflight';
import { resolveRunDeadlineSeconds } from './verify-budget';
import { cacheFlushStop } from './verify-cache-flush';
import type { StopReason, StreamSnapshot } from './verify-shard-diagnosis';
import { redactSecrets, taskStream } from './verify-shard-stream';
import type { VerifyPlan } from './verify-shards';
import { assignedTests } from './verify-unit-batches';

const ROOT = join(import.meta.dirname, '../../..');

const MAX_DEPENDENCY_NODES = 100_000;
const MAX_EXECUTION_PASSES = 1000;

export type ShardExecution = {
  readonly status: number;
  readonly stop: StopReason | null;
  readonly stream: StreamSnapshot;
};

type Deadline = { readonly remaining: number; readonly total: number };
type TurboShutdown = ReturnType<typeof createTurboShutdown>;
type Resources = ReturnType<typeof createRunnerResourceDiagnostics>;
type TaskStream = ReturnType<typeof taskStream>;

type PassState = { timedOut: boolean; stopReason: StopReason | null };

type PassContext = {
  readonly env: NodeJS.ProcessEnv;
  readonly child: ChildProcess;
  readonly output: TaskStream;
  readonly resources: Resources;
  readonly shutdown: TurboShutdown;
  readonly deadline: Deadline;
  readonly pass: PassState;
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

function startStreams(
  child: ChildProcess,
  tasks: VerifyPlan['tasks'],
  env: NodeJS.ProcessEnv,
  cacheDir: string
): TaskStream {
  const output = taskStream(
    tasks,
    (line) => process.stdout.write(`${redactSecrets(line, env)}\n`),
    {
      now: () => Number(process.hrtime.bigint()) / 1e6,
      completed: (task) =>
        existsSync(join(cacheDir, `${task.hash}-meta.json`)) &&
        existsSync(join(cacheDir, `${task.hash}.tar.zst`)),
    }
  );
  createInterface({
    input: present(child.stdout, 'turbo stdout'),
  }).on('line', output);
  createInterface({
    input: present(child.stderr, 'turbo stderr'),
  }).on('line', (line) => console.error(redactSecrets(line, env)));
  return output;
}

function onDeadline(ctx: PassContext): void {
  ctx.pass.timedOut = true;
  ctx.pass.stopReason = {
    kind: 'shard-deadline',
    deadlineSeconds: ctx.deadline.total,
  };
  announceDeadline(ctx.deadline.total, ctx.output.snapshot().running);
  ctx.resources('shard-timeout');
  ctx.shutdown.request();
}

function watchBudget(ctx: PassContext): void {
  if (ctx.shutdown.stopping()) return;
  const overBudget = ctx.output.tick();
  if (overBudget.length === 0) return;
  ctx.pass.timedOut = true;
  ctx.pass.stopReason ??= { kind: 'task-budget' };
  console.error(
    alarm(
      `TASK TIME BUDGET EXCEEDED: ${overBudget.join(', ')}. STOPPING TASKS; ALLOWING CACHE UPLOADS TO FLUSH.`,
      ctx.output.snapshot().running
    )
  );
  ctx.resources('task-timeout');
  ctx.shutdown.request();
}

function startTimers(ctx: PassContext): () => void {
  const timer = setTimeout(
    () => onDeadline(ctx),
    ctx.deadline.remaining * 1000
  );
  const monitor = setInterval(() => watchBudget(ctx), 1000);
  const heartbeat = setInterval(() => {
    ctx.output.heartbeat();
    ctx.resources('heartbeat');
  }, 30_000);
  return () => {
    clearTimeout(timer);
    clearInterval(monitor);
    clearInterval(heartbeat);
  };
}

function finishPass(ctx: PassContext, code: number | null): ShardExecution {
  const status = ctx.shutdown.cancelled()
    ? 130
    : ctx.pass.timedOut
      ? 124
      : (code ?? 1);
  return {
    status,
    stop: ctx.pass.stopReason,
    stream: ctx.output.snapshot(),
  };
}

function executePass(
  ids: readonly string[],
  env: NodeJS.ProcessEnv,
  tasks: VerifyPlan['tasks'],
  deadline: Deadline
): Promise<ShardExecution> {
  const cacheDir = resolveTurboCacheDir(ROOT, env);
  const cold = env['VERIFY_CACHE_MODE'] === 'cold';
  verifyExecution(ids, tasks, env);
  const resources = createRunnerResourceDiagnostics((line) =>
    process.stdout.write(`${redactSecrets(line, env)}\n`)
  );
  resources('start');
  const child = spawnTurbo(ids, env, cold);
  const output = startStreams(child, tasks, env, cacheDir);
  const shutdown = createTurboShutdown(child);
  const ctx: PassContext = {
    env,
    child,
    output,
    resources,
    shutdown,
    deadline,
    pass: { timedOut: false, stopReason: null },
  };
  process.on('SIGINT', shutdown.cancel);
  process.on('SIGTERM', shutdown.cancel);
  const clearTimers = startTimers(ctx);
  const cleanup = () => {
    shutdown.dispose();
    clearTimers();
    process.off('SIGINT', shutdown.cancel);
    process.off('SIGTERM', shutdown.cancel);
    output.tick();
  };
  return new Promise((resolve) => {
    child.on('error', (error) => {
      console.error(error);
      cleanup();
      resolve({
        status: 1,
        stop: ctx.pass.stopReason,
        stream: output.snapshot(),
      });
    });
    child.on('close', (code) => {
      cleanup();
      resolve(finishPass(ctx, code));
    });
  });
}

function reachesKilled(
  start: string,
  dependencies: ReadonlyMap<string, readonly string[]>,
  killed: ReadonlySet<string>
): boolean {
  const pending = [start];
  const seen = new Set<string>();
  for (let step = 0; step < MAX_DEPENDENCY_NODES; step++) {
    const id = pending.pop();
    if (id === undefined) return false;
    if (killed.has(id)) return true;
    if (!seen.has(id)) {
      seen.add(id);
      pending.push(...(dependencies.get(id) ?? []));
    }
  }
  throw new RangeError('task dependency graph exceeds its node limit');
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
  return ids.filter((id) => !reachesKilled(id, dependencies, killed));
}

const LEFTOVER_PASS_MIN_SECONDS = 30;

type Accumulated = {
  readonly finished: Map<string, StreamSnapshot['finished'][number]>;
  readonly failed: Map<string, StreamSnapshot['failed'][number]>;
  readonly overBudget: Map<string, StreamSnapshot['overBudget'][number]>;
};

function accumulate(into: Accumulated, stream: StreamSnapshot): void {
  for (const task of stream.finished) into.finished.set(task.taskId, task);
  for (const task of stream.failed) into.failed.set(task.taskId, task);
  for (const task of stream.overBudget) into.overBudget.set(task.taskId, task);
}

function nextPending(
  pending: readonly string[],
  tasks: VerifyPlan['tasks'],
  pass: ShardExecution,
  acc: Accumulated
): string[] {
  if (pass.stop?.kind !== 'task-budget' || pass.status === 130) return [];
  return tasksAfterSettled(pending, tasks, [
    ...acc.overBudget.keys(),
    ...acc.failed.keys(),
  ]);
}

function finalShard(
  pass: ShardExecution,
  acc: Accumulated,
  budgetKilled: boolean
): ShardExecution {
  return {
    status: budgetKilled && pass.status === 0 ? 124 : pass.status,
    stop: pass.stop ?? (budgetKilled ? { kind: 'task-budget' } : null),
    stream: {
      running: pass.stream.running,
      finished: [...acc.finished.values()],
      failed: [...acc.failed.values()],
      overBudget: [...acc.overBudget.values()],
    },
  };
}

function removeColdArtifacts(
  ids: readonly string[],
  tasks: VerifyPlan['tasks'],
  cacheDir: string
): void {
  for (const task of tasks.filter((task) => ids.includes(task.taskId)))
    for (const suffix of ['.tar.zst', '-meta.json'])
      rmSync(join(cacheDir, `${task.hash}${suffix}`), { force: true });
}

export async function executeShard(
  ids: readonly string[],
  env: NodeJS.ProcessEnv,
  tasks: VerifyPlan['tasks']
): Promise<ShardExecution> {
  if (env['VERIFY_CACHE_MODE'] === 'cold')
    removeColdArtifacts(ids, tasks, resolveTurboCacheDir(ROOT, env));
  const deadline = resolveRunDeadlineSeconds(env, {
    slowRunner: true,
  });
  const started = process.hrtime.bigint();
  const elapsed = () => Number(process.hrtime.bigint() - started) / 1e9;
  const acc: Accumulated = {
    finished: new Map(),
    failed: new Map(),
    overBudget: new Map(),
  };
  let pending = [...ids];
  let budgetKilled = false;
  for (let turn = 0; turn < MAX_EXECUTION_PASSES; turn++) {
    const pass = await executePass(pending, env, tasks, {
      remaining: deadline - elapsed(),
      total: deadline,
    });
    accumulate(acc, pass.stream);
    budgetKilled ||= pass.stop?.kind === 'task-budget';
    const next =
      env['GITHUB_WORKFLOW'] === 'Release'
        ? []
        : nextPending(pending, tasks, pass, acc);
    if (next.length === 0 || deadline - elapsed() < LEFTOVER_PASS_MIN_SECONDS)
      return finalShard(pass, acc, budgetKilled);
    console.error(
      `Continuing the shard past ${[...acc.overBudget.keys()].join(', ')}: ${next.length} task(s) can still pass and be cached. The shard stays red.`
    );
    pending = next;
  }
  throw new RangeError(
    `shard exceeds ${MAX_EXECUTION_PASSES} execution passes`
  );
}

function verifyExecution(
  ids: readonly string[],
  tasks: VerifyPlan['tasks'],
  env: NodeJS.ProcessEnv
): void {
  const members = assignedTests(ids, env);
  const dry = dryRunPlan(
    [
      'run',
      ...ids,
      ...members.keys(),
      '--framework-inference=false',
      '--cache=local:rw',
    ],
    ROOT,
    env
  );
  const expected = new Map(tasks.map((task) => [task.taskId, task]));
  for (const task of dry.tasks) {
    if (members.get(task.taskId) === task.hash) {
      members.delete(task.taskId);
      continue;
    }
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
  if (members.size > 0)
    throw new Error('Missing batch members ' + [...members.keys()].join(', '));
}
