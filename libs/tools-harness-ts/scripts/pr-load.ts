#!/usr/bin/env bun
// @io-wall-ok clock timers environment filesystem process dynamic
import { execFileSync } from 'node:child_process';
import { mkdirSync, openSync, readFileSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { join } from 'node:path';
import type { Subprocess } from 'bun';

const METRICS_DIRECTORY = '.cache/pr-load';
const GIB = 1024 ** 3;

type Phases = Record<string, number>;
type ResourceUsage = ReturnType<Subprocess['resourceUsage']>;

export function memoryFraction(meminfo: string): number {
  const read = (field: string) =>
    Number(new RegExp(`^${field}:\\s+(\\d+)`, 'm').exec(meminfo)?.[1]);
  const total = read('MemTotal');
  return (total - read('MemAvailable')) / total;
}

export function parseGateLog(log: string): {
  readonly phases: Phases;
  readonly counts: Record<string, number>;
} {
  const phases: Phases = {};
  for (const match of log.matchAll(/\b(plan|prefetch|turbo) ([\d.]+)s/g)) {
    const [, phase, seconds] = match;
    if (phase !== undefined && seconds !== undefined)
      phases[phase] = Number(seconds);
  }
  const tasks = /(\d+) tasks — (\d+) cached, (\d+) to execute/.exec(log);
  return {
    phases,
    counts: tasks
      ? {
          tasks: Number(tasks[1]),
          hits: Number(tasks[2]),
          misses: Number(tasks[3]),
        }
      : {},
  };
}

export function turboConcurrency(
  cores: number,
  availableMemoryBytes: number
): number {
  return Math.max(
    1,
    Math.min(cores, Math.floor(availableMemoryBytes / (2 * GIB)) - 1)
  );
}

function isGateModule(
  value: unknown
): value is { readonly PR_TASKS: readonly string[] } {
  return (
    typeof value === 'object' &&
    value !== null &&
    'PR_TASKS' in value &&
    Array.isArray(value.PR_TASKS) &&
    value.PR_TASKS.every((task) => typeof task === 'string')
  );
}

async function gateTasks(): Promise<string[]> {
  const loaded: unknown = await import(
    join(import.meta.dirname, 'pr-tasks.ts')
  );
  if (!isGateModule(loaded))
    throw new Error('pr-tasks.ts must export PR_TASKS as a list of strings');
  return [...loaded.PR_TASKS];
}

function gateEnvironment(
  revision: string,
  concurrency: number
): NodeJS.ProcessEnv {
  return {
    ...process.env,
    PR_HEAD: revision,
    PR_BASE: execFileSync('git', ['rev-parse', 'HEAD^'], {
      encoding: 'utf8',
    }).trim(),
    TURBO_CONCURRENCY: String(concurrency),
    RAYON_NUM_THREADS: '1',
    VERIFY_LINT_THREADS: '1',
    GOMAXPROCS: '1',
  };
}

function spawnGate(
  gate: readonly string[],
  logFile: number,
  env: NodeJS.ProcessEnv
) {
  return Bun.spawn(
    [
      'bun',
      'run',
      'libs/secrets-server-ts/scripts/secrets-run.ts',
      '--fixture',
      '--',
      'bun',
      'run',
      'libs/tools-harness-ts/scripts/turbo-ci-run.ts',
      ...gate,
    ],
    { stdout: logFile, stderr: logFile, env }
  );
}

function writeMetrics(metrics: {
  readonly revision: string;
  readonly exitCode: number;
  readonly elapsed: number;
  readonly usage: ResourceUsage | undefined;
  readonly peakMemory: number;
  readonly concurrency: number;
  readonly log: string;
}): void {
  const { revision, exitCode, elapsed, usage, peakMemory, concurrency, log } =
    metrics;
  const cpuSeconds = Number(usage?.cpuTime.total ?? 0n) / 1e6;
  const { phases, counts } = parseGateLog(log);
  writeFileSync(
    join(METRICS_DIRECTORY, 'metrics.json'),
    JSON.stringify({
      revision,
      exitCode,
      wallSeconds: elapsed,
      cpuSeconds,
      maxProcessRssKiB: Math.round((usage?.maxRSS ?? 0) / 1024),
      cpuFraction: cpuSeconds / (elapsed * availableParallelism()),
      peakHostMemoryFraction: peakMemory,
      slots: concurrency,
      phases,
      ...counts,
    })
  );
}

async function run(): Promise<number> {
  const revision = process.env['REVISION'] ?? '';
  const gate = await gateTasks();
  const concurrency = turboConcurrency(
    availableParallelism(),
    process.availableMemory()
  );
  mkdirSync(METRICS_DIRECTORY, { recursive: true });
  const logPath = join(METRICS_DIRECTORY, 'gate.log');
  const logFile = openSync(logPath, 'w');
  const started = performance.now();
  let peakMemory = memoryFraction(readFileSync('/proc/meminfo', 'utf8'));
  const child = spawnGate(
    gate,
    logFile,
    gateEnvironment(revision, concurrency)
  );
  const sampler = setInterval(() => {
    peakMemory = Math.max(
      peakMemory,
      memoryFraction(readFileSync('/proc/meminfo', 'utf8'))
    );
  }, 1000);
  const exitCode = await child.exited;
  clearInterval(sampler);
  const elapsed = (performance.now() - started) / 1000;
  const usage = child.resourceUsage();
  const log = readFileSync(logPath, 'utf8');
  process.stdout.write(`${log}\n`);
  writeMetrics({
    revision,
    exitCode,
    elapsed,
    usage,
    peakMemory,
    concurrency,
    log,
  });
  return exitCode;
}

if (import.meta.main) process.exit(await run());
