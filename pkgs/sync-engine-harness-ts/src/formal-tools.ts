// @io-wall-ok process filesystem environment timers

import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { delimiter, join } from 'node:path';
import { present } from '@pkgs/assert-root-shared-ts/present';

const FORMAL_DIR = join(import.meta.dirname, '../formal');
const LEAN_DIR = join(FORMAL_DIR, 'lean');
const TLA_DIR = join(FORMAL_DIR, 'tla');
const CACHE_DIR = join(import.meta.dirname, '../.cache/tlc');

const LEAN_VERSION = '4.36.0';
const LEAN_BUILD_TIMEOUT_MS = 180_000;
const TLC_TIMEOUT_MS = 240_000;

export const ALLOWED_LEAN_AXIOMS: ReadonlySet<string> = new Set([
  'propext',
  'Classical.choice',
  'Quot.sound',
]);

function miseWhere(tool: string): string | null {
  const result = spawnSync('mise', ['where', tool], {
    cwd: LEAN_DIR,
    encoding: 'utf8',
  });
  const path = result.stdout.trim();
  return result.status === 0 && path.length > 0 ? path : null;
}

function resolveApalache():
  | { readonly home: string }
  | { readonly error: string } {
  const home = process.env['APALACHE_HOME'] ?? miseWhere('http:apalache');
  const jar = home === null ? '' : join(home, 'lib', 'apalache.jar');
  return home !== null && existsSync(jar)
    ? { home }
    : {
        error:
          'Apalache is not installed: run `mise install` at the repo root (mise.toml pins http:apalache and java)',
      };
}

function leanEnv(): NodeJS.ProcessEnv {
  const home = process.env['LEAN_HOME'] ?? miseWhere('lean');
  const bin = home === null ? '' : join(home, 'bin');
  const path = process.env['PATH'] ?? '';
  return {
    ...process.env,
    PATH: existsSync(bin) ? `${bin}${delimiter}${path}` : path,
  };
}

export type LeanCheck = {
  readonly built: boolean;
  readonly output: string;
  readonly axiomsByTheorem: ReadonlyMap<string, readonly string[]>;
};

const AXIOMS_LINE = /^'([^']+)' depends on axioms: \[([^\]]*)\]$/;
const NO_AXIOMS_LINE = /^'([^']+)' does not depend on any axioms$/;

export function parseLeanAxioms(
  output: string
): ReadonlyMap<string, readonly string[]> {
  const found = new Map<string, readonly string[]>();
  for (const raw of output.split('\n')) {
    const line = raw.trim();
    const withAxioms = AXIOMS_LINE.exec(line);
    if (withAxioms !== null) {
      found.set(
        present(withAxioms[1], 'withAxioms[1]'),
        present(withAxioms[2], 'withAxioms[2]')
          .split(',')
          .map((name) => name.trim())
          .filter((name) => name !== '')
      );
      continue;
    }
    const none = NO_AXIOMS_LINE.exec(line);
    if (none !== null) found.set(present(none[1], 'none[1]'), []);
  }
  return found;
}

export async function checkLean(): Promise<LeanCheck> {
  const env = leanEnv();
  const build = await spawnCapture('lake', ['build'], {
    cwd: LEAN_DIR,
    timeoutMs: LEAN_BUILD_TIMEOUT_MS,
    env,
  });
  if (build.code !== 0) {
    return {
      built: false,
      output:
        build.code === null
          ? `lake did not run (${build.output}); run \`mise install\` at the repo root, which pins lean ${LEAN_VERSION}`
          : build.output,
      axiomsByTheorem: new Map(),
    };
  }
  const axioms = await spawnCapture(
    'lake',
    ['env', 'lean', 'syncproofs/axioms.lean'],
    { cwd: LEAN_DIR, timeoutMs: LEAN_BUILD_TIMEOUT_MS, env }
  );
  return {
    built: axioms.code === 0,
    output: axioms.output,
    axiomsByTheorem: parseLeanAxioms(axioms.output),
  };
}

export type TlcRun = {
  readonly config: string;
  readonly exitCode: number | null;
  readonly output: string;
  readonly violated: readonly string[];
  readonly statesGenerated: number | null;
  readonly distinctStates: number | null;
};

const VIOLATION_PATTERNS: readonly RegExp[] = [
  /Error: Invariant (\w+) is violated/g,
  /Error: Action property (\w+) is violated/g,
  /Error: Temporal properties were violated/g,
  /Error: Deadlock reached/g,
];

export function parseTlcOutput(
  config: string,
  exitCode: number | null,
  output: string
): TlcRun {
  const violated: string[] = [];
  for (const pattern of VIOLATION_PATTERNS) {
    for (const match of output.matchAll(pattern)) {
      violated.push(match[1] ?? match[0].replace('Error: ', ''));
    }
  }
  const states = /(\d+) states generated, (\d+) distinct states found/.exec(
    output
  );
  return {
    config,
    exitCode,
    output,
    violated,
    statesGenerated: states === null ? null : Number(states[1]),
    distinctStates: states === null ? null : Number(states[2]),
  };
}

type SpawnOptions = {
  readonly cwd: string;
  readonly timeoutMs: number;
  readonly env?: NodeJS.ProcessEnv;
};

function spawnCapture(
  command: string,
  args: readonly string[],
  options: SpawnOptions
): Promise<{ code: number | null; output: string }> {
  const { cwd, timeoutMs, env = process.env } = options;
  return new Promise((resolve) => {
    const child = spawn(command, [...args], {
      cwd,
      env,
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

export type TlcLimits = {
  readonly heapMb: number;
  readonly timeoutMs: number;
};

const PULL_REQUEST_LIMITS: TlcLimits = {
  heapMb: 1024,
  timeoutMs: TLC_TIMEOUT_MS,
};

export async function runTlc(
  config: string,
  limits: TlcLimits = PULL_REQUEST_LIMITS
): Promise<TlcRun | { readonly error: string }> {
  const apalache = resolveApalache();
  if ('error' in apalache) return apalache;
  const java = miseWhere('java');
  const binary = java === null ? 'java' : join(java, 'bin', 'java');
  const metadir = join(CACHE_DIR, config.replace(/\.cfg$/, ''));
  const tmpdir = join(metadir, 'tmp');
  mkdirSync(tmpdir, { recursive: true });
  const result = await spawnCapture(
    binary,
    [
      `-Xmx${String(limits.heapMb)}m`,
      '-XX:+UseParallelGC',
      `-Djava.io.tmpdir=${tmpdir}`,
      '-cp',
      join(apalache.home, 'lib', 'apalache.jar'),
      'tlc2.TLC',
      '-deadlock',
      '-workers',
      '1',
      '-config',
      config,
      '-metadir',
      metadir,
      'protocol.tla',
    ],
    { cwd: TLA_DIR, timeoutMs: limits.timeoutMs }
  );
  return parseTlcOutput(config, result.code, result.output);
}

type TlcOutcome = TlcRun | { readonly error: string };
type TlcJob = { readonly config: string; readonly index: number };

async function runTlcLane(
  queue: TlcJob[],
  results: TlcOutcome[],
  limits: TlcLimits,
  jobCount: number
): Promise<void> {
  for (let attempt = 0; attempt < jobCount; attempt += 1) {
    const job = queue.shift();
    if (job === undefined) return;
    results[job.index] = await runTlc(job.config, limits);
  }
}

export async function runTlcPool(
  configs: readonly string[],
  limits: TlcLimits = PULL_REQUEST_LIMITS
): Promise<readonly TlcOutcome[]> {
  const results: TlcOutcome[] = [];
  const queue: TlcJob[] = configs.map((config, index) => ({ config, index }));
  const lanes = Math.max(1, availableParallelism() - 1);
  await Promise.all(
    Array.from({ length: lanes }, () =>
      runTlcLane(queue, results, limits, configs.length)
    )
  );
  return results;
}
