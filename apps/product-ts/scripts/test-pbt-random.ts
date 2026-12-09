#!/usr/bin/env bun
// @io-wall-ok process environment
import { availableParallelism } from 'node:os';

import { discoverPbtTests } from './discover';
import { formatShard, nightlyShard, shareOf } from './nightly-shard';
import { notifyPbtFailure } from './notify-failure';
import {
  DEFAULT_NUM_RUNS,
  DEFAULT_SAMPLE_INTERRUPT_MS,
  REPO_ROOT,
  runPbtSuite,
} from './run-suite';
import { randomAttemptSeed } from './seed';
import { recordSeeds } from './seed-record';
import { PbtSessionUi } from './ui';

type Cli = {
  readonly attempts: number;
  readonly concurrency: number;
};

type PbtFiles = Awaited<ReturnType<typeof discoverPbtTests>>;
type SuiteResult = Awaited<ReturnType<typeof runPbtSuite>>;
type AttemptRecord = { seed: number; failedFiles: readonly string[] };

type RunContext = {
  readonly cli: Cli;
  readonly ui: PbtSessionUi;
  readonly files: PbtFiles;
  readonly suiteFiles: number;
  readonly shard: ReturnType<typeof nightlyShard>;
  readonly attempts: AttemptRecord[];
};

const CONCURRENCY_FLAGS: ReadonlySet<string> = new Set(['--concurrency', '-j']);

function parseConcurrency(raw: string | undefined): number {
  if (raw === undefined || raw.length === 0) {
    const cpus = availableParallelism();
    return Math.max(1, Math.min(6, cpus));
  }
  const n = Number.parseInt(raw, 10);
  if (!Number.isFinite(n) || n < 1) {
    throw new Error('concurrency must be a positive integer');
  }
  return n;
}

function parseAttempts(positional: readonly string[]): number {
  if (positional.length === 0) return 1;
  const n = Number.parseInt(positional[0] ?? '', 10);
  if (!Number.isFinite(n) || n < 1) {
    throw new Error('attempts must be a positive integer');
  }
  return n;
}

function acceptPositional(arg: string, positional: string[]): void {
  if (arg === '--help' || arg === '-h') {
    printUsage();
    process.exit(0);
  }
  if (arg.startsWith('-')) {
    throw new Error(`unknown option: ${arg}`);
  }
  positional.push(arg);
}

function parseCli(argv: ReadonlyArray<string>): Cli {
  let concurrency = parseConcurrency(process.env['PBT_CONCURRENCY']);
  const positional: string[] = [];
  let flagAwaitingValue: string | null = null;
  for (const arg of argv.slice(2)) {
    if (flagAwaitingValue !== null) {
      concurrency = parseConcurrency(arg);
      flagAwaitingValue = null;
    } else if (CONCURRENCY_FLAGS.has(arg)) {
      flagAwaitingValue = arg;
    } else {
      acceptPositional(arg, positional);
    }
  }
  if (flagAwaitingValue !== null) {
    throw new Error(`${flagAwaitingValue} requires a number`);
  }
  return { attempts: parseAttempts(positional), concurrency };
}

function parseCliOrExit(): Cli {
  try {
    return parseCli(process.argv);
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    printUsage();
    process.exit(1);
  }
}

function printUsage(): void {
  console.error(`usage: bun run test:pbt:random [attempts] [--concurrency N]

  attempts       independent suite runs (default 1); stops on first failure
  --concurrency  parallel file workers (default: min(6, CPU count), or PBT_CONCURRENCY)
`);
}

function attemptSeed(): number {
  const seed =
    process.env['FC_SEED'] === undefined
      ? randomAttemptSeed()
      : Number(process.env['FC_SEED']);
  if (!Number.isInteger(seed) || seed < -(2 ** 31) || seed >= 2 ** 31)
    throw new Error('FC_SEED must be a signed 32-bit integer');
  return seed;
}

function failedFiles(result: SuiteResult): string[] {
  return result.results.filter((r) => r.code !== 0).map((r) => r.file);
}

async function runAttempt(
  context: RunContext,
  attempt: number
): Promise<boolean> {
  const seed = attemptSeed();
  context.ui.beginAttempt(attempt, seed);
  const result = await runPbtSuite({
    repoRoot: REPO_ROOT,
    files: context.files,
    concurrency: context.cli.concurrency,
    seed,
    numRuns: DEFAULT_NUM_RUNS,
    sampleInterruptMs: DEFAULT_SAMPLE_INTERRUPT_MS,
    ui: context.ui,
  });
  const failed = failedFiles(result);
  context.attempts.push({ seed, failedFiles: failed });
  recordSeeds('pbt-random', {
    shard: formatShard(context.shard),
    files: context.files.length,
    suiteFiles: context.suiteFiles,
    numRuns: DEFAULT_NUM_RUNS,
    attempts: context.attempts,
  });
  if (!result.ok) {
    context.ui.stopSession();
    notifyPbtFailure({ seed, failedFiles: failed });
    return false;
  }
  return true;
}

async function main(): Promise<void> {
  const cli = parseCliOrExit();
  const allFiles = await discoverPbtTests(REPO_ROOT);
  if (allFiles.length === 0) {
    console.error('no property tests found under pkgs/ or libs/');
    process.exitCode = 1;
    return;
  }
  const shard = nightlyShard(process.env);
  const ui = new PbtSessionUi({
    totalFiles: shareOf(allFiles, shard).length,
    concurrency: cli.concurrency,
    numRuns: DEFAULT_NUM_RUNS,
    attempts: cli.attempts,
  });
  const context: RunContext = {
    cli,
    ui,
    files: shareOf(allFiles, shard),
    suiteFiles: allFiles.length,
    shard,
    attempts: [],
  };
  ui.startSession();
  for (let attempt = 1; attempt <= cli.attempts; attempt += 1) {
    if (!(await runAttempt(context, attempt))) {
      process.exitCode = 1;
      return;
    }
  }
  ui.stopSession();
}

main().catch((error) => {
  console.error(error);
  notifyPbtFailure({ seed: 0, failedFiles: [] });
  process.exit(1);
});
