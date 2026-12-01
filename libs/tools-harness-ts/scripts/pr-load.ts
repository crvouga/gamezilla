#!/usr/bin/env bun
// @io-wall-ok clock timers environment filesystem process dynamic
import { execFileSync } from 'node:child_process';
import { mkdirSync, openSync, readFileSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { join } from 'node:path';

const METRICS_DIRECTORY = '.cache/pr-load';
const GIB = 1024 ** 3;

type Phases = Record<string, number>;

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
  for (const [, phase, seconds] of log.matchAll(
    /\b(plan|prefetch|turbo) ([\d.]+)s/g
  ))
    phases[phase as string] = Number(seconds);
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

async function gateTasks(): Promise<string[]> {
  const { PR_TASKS } = (await import(
    join(import.meta.dirname, 'pr-tasks.ts')
  )) as { PR_TASKS: readonly string[] };
  return [...PR_TASKS];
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
  const child = Bun.spawn(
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
    {
      stdout: logFile,
      stderr: logFile,
      env: {
        ...process.env,
        PR_HEAD: revision,
        PR_BASE: execFileSync('git', ['rev-parse', 'HEAD^'], {
          encoding: 'utf8',
        }).trim(),
        TURBO_CONCURRENCY: String(concurrency),
        RAYON_NUM_THREADS: '1',
        VERIFY_LINT_THREADS: '1',
        GOMAXPROCS: '1',
      },
    }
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
  console.log(log);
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
  return exitCode;
}

if (import.meta.main) process.exit(await run());
