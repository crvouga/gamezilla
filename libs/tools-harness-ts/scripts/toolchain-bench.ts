// @io-wall-ok process filesystem clock timers
import { type ChildProcess, spawn } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { availableParallelism, totalmem } from 'node:os';
import { join, resolve } from 'node:path';
import { removeTree } from '@pkgs/fs-server-ts/remove-tree';
import { isNumber, isRecord, parseJson, recordOf } from './json-narrow';
import { BENCH_CASES, type BenchCase } from './toolchain-bench-cases';
import {
  type BenchBudget,
  type BenchSample,
  type BenchSummary,
  budgetBreaches,
  summarize,
  throughputPerMinute,
} from './toolchain-bench-stats';

const REPO_ROOT = resolve(import.meta.dirname, '../../..');
const BUDGETS_PATH = join(import.meta.dirname, '../toolchain-budgets.json');
const CLOCK_TICKS_PER_SECOND = 100;
const PAGE_BYTES = 4096;
const SAMPLE_INTERVAL_MS = 50;
const MAX_SAMPLE_TICKS = 1_000_000;

type ProcessEntry = { readonly ppid: number; readonly rssPages: number };

function statFields(pid: number | 'self'): readonly string[] | null {
  try {
    const stat = readFileSync(`/proc/${pid}/stat`, 'utf8');
    return stat.slice(stat.lastIndexOf(')') + 2).split(' ');
  } catch {
    return null;
  }
}

function waitedChildTicks(): number {
  const fields = statFields('self');
  return Number(fields?.[13] ?? 0) + Number(fields?.[14] ?? 0);
}

function processTable(): ReadonlyMap<number, ProcessEntry> {
  const table = new Map<number, ProcessEntry>();
  for (const name of readdirSync('/proc')) {
    const pid = Number(name);
    if (!Number.isInteger(pid)) continue;
    const fields = statFields(pid);
    if (fields === null) continue;
    table.set(pid, {
      ppid: Number(fields[1]),
      rssPages: Number(fields[21]),
    });
  }
  return table;
}

function descendants(
  roots: readonly number[],
  table: ReadonlyMap<number, ProcessEntry>
): ReadonlySet<number> {
  const tree = new Set(roots);
  for (const pid of tree) {
    for (const [child, entry] of table) {
      if (entry.ppid === pid) tree.add(child);
    }
  }
  return tree;
}

function exitOf(child: ChildProcess): Promise<number> {
  return new Promise((done) => {
    child.on('error', () => done(127));
    child.on('close', (code) => done(code ?? 1));
  });
}

async function measure(
  benchCase: BenchCase,
  instances: number
): Promise<BenchSample> {
  const cwd = join(REPO_ROOT, benchCase.cwd);
  const ticksBefore = waitedChildTicks();
  const startedAt = performance.now();
  const children = Array.from({ length: instances }, () =>
    spawn(benchCase.command[0] ?? '', benchCase.command.slice(1), {
      cwd,
      stdio: 'ignore',
    })
  );
  const exits = Promise.all(children.map(exitOf));
  const seen = new Set<number>();
  let peakPages = 0;
  let finished = false;
  void exits.then(() => {
    finished = true;
  });
  for (let tick = 0; tick < MAX_SAMPLE_TICKS && !finished; tick++) {
    const table = processTable();
    const tree = descendants(
      children.flatMap((child) => (child.pid === undefined ? [] : [child.pid])),
      table
    );
    let pages = 0;
    for (const pid of tree) {
      seen.add(pid);
      pages += table.get(pid)?.rssPages ?? 0;
    }
    peakPages = Math.max(peakPages, pages);
    await new Promise((wake) => setTimeout(wake, SAMPLE_INTERVAL_MS));
  }
  const codes = await exits;
  return {
    wallMs: performance.now() - startedAt,
    cpuMs: ((waitedChildTicks() - ticksBefore) * 1000) / CLOCK_TICKS_PER_SECOND,
    peakRssMb: (peakPages * PAGE_BYTES) / 1048576,
    processes: seen.size,
    exitCode: Math.max(...codes),
  };
}

async function runCase(
  benchCase: BenchCase,
  iterations: number,
  instances: number
): Promise<readonly BenchSample[]> {
  const samples: BenchSample[] = [];
  if (benchCase.warmup) await measure(benchCase, 1);
  for (let index = 0; index < iterations; index++) {
    for (const path of benchCase.coldPaths ?? [])
      removeTree(join(REPO_ROOT, benchCase.cwd, path));
    samples.push(await measure(benchCase, instances));
  }
  return samples;
}

function isBenchBudget(value: unknown): value is BenchBudget {
  return (
    isRecord(value) &&
    isNumber(value['wallMs']) &&
    isNumber(value['cpuMs']) &&
    isNumber(value['peakRssMb'])
  );
}

function readBudgets(): Readonly<Record<string, BenchBudget>> {
  return parseJson(
    readFileSync(BUDGETS_PATH, 'utf8'),
    recordOf(isBenchBudget),
    BUDGETS_PATH
  );
}

function option(name: string, fallback: string): string {
  const flag = process.argv.indexOf(`--${name}`);
  return flag === -1 ? fallback : (process.argv[flag + 1] ?? fallback);
}

const VALUE_OPTIONS = new Set(['--iterations', '--parallel', '--json']);

function selectedCases(): readonly string[] {
  return process.argv
    .slice(2)
    .filter(
      (arg, index, args) =>
        !arg.startsWith('--') && !VALUE_OPTIONS.has(args[index - 1] ?? '')
    );
}

function caseLine(
  id: string,
  summary: BenchSummary,
  failed: boolean,
  instances: number
): string {
  return `${id.padEnd(24)} wall ${String(summary.wallMs).padStart(7)} ms  cpu ${String(summary.cpuMs).padStart(7)} ms  rss ${String(summary.peakRssMb).padStart(5)} MB  procs ${String(summary.processes).padStart(4)}  ${throughputPerMinute(instances, summary.wallMs)}/min${failed ? '  EXIT≠0' : ''}`;
}

async function measureCases(options: {
  readonly iterations: number;
  readonly instances: number;
  readonly only: ReadonlySet<string>;
  readonly checkBudgets: boolean;
  readonly budgets: Readonly<Record<string, BenchBudget>>;
}): Promise<{
  readonly results: Record<string, unknown>;
  readonly breaches: string[];
}> {
  const results: Record<string, unknown> = {};
  const breaches: string[] = [];
  for (const benchCase of BENCH_CASES) {
    if (options.only.size > 0 && !options.only.has(benchCase.id)) continue;
    const samples = await runCase(
      benchCase,
      options.iterations,
      options.instances
    );
    const summary = summarize(samples);
    const failed = samples.some((sample) => sample.exitCode !== 0);
    results[benchCase.id] = { ...summary, failed };
    process.stdout.write(
      `${caseLine(benchCase.id, summary, failed, options.instances)}\n`
    );
    if (options.checkBudgets && options.instances === 1)
      breaches.push(
        ...budgetBreaches(benchCase.id, summary, options.budgets[benchCase.id])
      );
  }
  return { results, breaches };
}

async function main(): Promise<number> {
  if (!existsSync('/proc/self/stat')) {
    console.error('toolchain-bench measures process trees through Linux /proc');
    return 2;
  }
  const iterations = Number(option('iterations', '3'));
  const instances = Number(option('parallel', '1'));
  const check = process.argv.includes('--check');
  const budgets: Readonly<Record<string, BenchBudget>> = check
    ? readBudgets()
    : {};
  const report: Record<string, unknown> = {
    machine: {
      cpus: availableParallelism(),
      memoryGb: Math.round(totalmem() / 2 ** 30),
      bun: Bun.version,
    },
    iterations,
    instances,
  };
  const { results, breaches } = await measureCases({
    iterations,
    instances,
    only: new Set(selectedCases()),
    checkBudgets: check,
    budgets,
  });
  report['results'] = results;
  const out = option('json', '');
  if (out !== '') writeFileSync(out, `${JSON.stringify(report, null, 2)}\n`);
  for (const breach of breaches) console.error(breach);
  return breaches.length === 0 ? 0 : 1;
}

process.exit(await main());
