// @io-wall-ok process filesystem environment timers

import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { join } from 'node:path';

const PACKAGE_ROOT = join(import.meta.dirname, '..');
export const RECONCILIATION_TLA_DIR = join(PACKAGE_ROOT, 'formal', 'tla');
const RECONCILIATION_MODULE = 'reconciliation.tla';
const CACHE_DIR = join(PACKAGE_ROOT, '.cache', 'tlc');

type TlcLimits = {
  readonly heapMb: number;
  readonly timeoutMs: number;
  readonly jvm: readonly string[];
  readonly lanes: number;
};

const PULL_REQUEST_LIMITS: TlcLimits = {
  heapMb: 1024,
  timeoutMs: 120_000,
  jvm: ['-XX:+UseSerialGC', '-XX:TieredStopAtLevel=1'],
  lanes: 4,
};

export const NIGHTLY_LIMITS: TlcLimits = {
  heapMb: 3072,
  timeoutMs: 25 * 60_000,
  jvm: ['-XX:+UseParallelGC'],
  lanes: 2,
};

export type TlcRun = {
  readonly config: string;
  readonly exitCode: number | null;
  readonly output: string;
  readonly distinctStates: number | null;
};

export type TlcResult = TlcRun | { readonly error: string };

type Toolchain = { readonly java: string; readonly jar: string };

function miseWhere(tool: string): string | null {
  const result = spawnSync('mise', ['where', tool], {
    cwd: PACKAGE_ROOT,
    encoding: 'utf8',
  });
  const path = result.stdout?.trim() ?? '';
  return result.status === 0 && path.length > 0 ? path : null;
}

function resolveToolchain(): Toolchain | { readonly error: string } {
  const apalache =
    process.env['APALACHE_HOME'] ?? miseWhere('http:apalache') ?? '';
  const javaHome = process.env['JAVA_HOME'] ?? miseWhere('java') ?? '';
  const jar = join(apalache, 'lib', 'apalache.jar');
  const java = join(javaHome, 'bin', 'java');
  return existsSync(jar) && existsSync(java)
    ? { java, jar }
    : {
        error:
          'TLC is not installed: run `mise install java http:apalache` at the repo root (mise.toml pins both)',
      };
}

function spawnCapture(
  command: string,
  args: readonly string[],
  timeoutMs: number
): Promise<{ readonly code: number | null; readonly output: string }> {
  return new Promise((resolve) => {
    const child = spawn(command, [...args], {
      cwd: RECONCILIATION_TLA_DIR,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let output = '';
    child.stdout.on('data', (chunk) => {
      output += String(chunk);
    });
    child.stderr.on('data', (chunk) => {
      output += String(chunk);
    });
    const timer = globalThis.setTimeout(() => child.kill('SIGKILL'), timeoutMs);
    child.on('close', (code) => {
      globalThis.clearTimeout(timer);
      resolve({ code, output });
    });
    child.on('error', (error) => {
      globalThis.clearTimeout(timer);
      resolve({ code: null, output: String(error) });
    });
  });
}

function distinctStatesOf(output: string): number | null {
  const counts = [...output.matchAll(/([\d,]+) distinct states found/g)].at(
    -1
  )?.[1];
  return counts === undefined ? null : Number(counts.replaceAll(',', ''));
}

function workDir(name: string): string {
  const dir = join(CACHE_DIR, name);
  mkdirSync(join(dir, 'tmp'), { recursive: true });
  return dir;
}

async function runJava(
  config: string,
  extra: readonly string[],
  limits: TlcLimits,
  dir: string
): Promise<TlcResult> {
  const toolchain = resolveToolchain();
  if ('error' in toolchain) return toolchain;
  const result = await spawnCapture(
    toolchain.java,
    [
      `-Xmx${String(limits.heapMb)}m`,
      ...limits.jvm,
      `-Djava.io.tmpdir=${join(dir, 'tmp')}`,
      '-cp',
      toolchain.jar,
      'tlc2.TLC',
      '-deadlock',
      '-workers',
      '1',
      '-metadir',
      join(dir, 'meta'),
      '-config',
      config,
      ...extra,
      RECONCILIATION_MODULE,
    ],
    limits.timeoutMs
  );
  return {
    config,
    exitCode: result.code,
    output: result.output,
    distinctStates: distinctStatesOf(result.output),
  };
}

function runTlc(
  config: string,
  limits: TlcLimits = PULL_REQUEST_LIMITS,
  workspace = 'check'
): Promise<TlcResult> {
  return runJava(
    config,
    [],
    limits,
    workDir(`${workspace}-${config.replace(/\.cfg$/, '')}`)
  );
}

export async function runTlcPool(
  configs: readonly string[],
  limits: TlcLimits = PULL_REQUEST_LIMITS,
  workspace = 'check'
): Promise<readonly TlcResult[]> {
  const results: TlcResult[] = [];
  const queue = configs.map((config, index) => ({ config, index }));
  const lanes = Math.max(1, Math.min(limits.lanes, availableParallelism() - 1));
  await Promise.all(
    Array.from({ length: lanes }, async () => {
      for (let claimed = 0; claimed < configs.length; claimed++) {
        const job = queue.shift();
        if (job === undefined) return;
        results[job.index] = await runTlc(job.config, limits, workspace);
      }
    })
  );
  return results;
}

export type Simulation = {
  readonly config: string;
  readonly traces: number;
  readonly depth: number;
  readonly seed: number;
};

export async function simulateTraces(
  simulation: Simulation
): Promise<readonly string[] | { readonly error: string }> {
  const dir = workDir(`simulate-${simulation.config.replace(/\.cfg$/, '')}`);
  const traces = join(
    dir,
    `traces-${String(simulation.seed)}-${String(simulation.traces)}-${String(simulation.depth)}`
  );
  mkdirSync(traces, { recursive: true });
  const run = await runJava(
    simulation.config,
    [
      '-simulate',
      `file=${join(traces, 'trace')},num=${String(simulation.traces)}`,
      '-depth',
      String(simulation.depth),
      '-seed',
      String(simulation.seed),
    ],
    PULL_REQUEST_LIMITS,
    dir
  );
  if ('error' in run) return run;
  if (run.exitCode !== 0) return { error: run.output.slice(-2000) };
  return readdirSync(traces)
    .sort()
    .map((name) => readFileSync(join(traces, name), 'utf8'));
}
