// @io-wall-ok

import { spawn } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { delimiter, join } from 'node:path';
import { capture } from '@pkgs/os-server-ts/command';
import { resolveApalache } from '@pkgs/quint-server-ts/apalache';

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
  const result = capture('mise', ['where', tool], { cwd: LEAN_DIR });
  const path = result.stdout.trim();
  return result.status === 0 && path.length > 0 ? path : null;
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
        withAxioms[1]!,
        withAxioms[2]!
          .split(',')
          .map((name) => name.trim())
          .filter((name) => name !== '')
      );
      continue;
    }
    const none = NO_AXIOMS_LINE.exec(line);
    if (none !== null) found.set(none[1]!, []);
  }
  return found;
}

export function checkLean(): LeanCheck {
  const env = leanEnv();
  const build = capture('lake', ['build'], {
    cwd: LEAN_DIR,
    env,
    timeoutMs: LEAN_BUILD_TIMEOUT_MS,
  });
  const built = build.status === 0;
  if (!built) {
    return {
      built,
      output:
        build.status === null
          ? `lake did not run (${build.stderr}); run \`mise install\` at the repo root, which pins lean ${LEAN_VERSION}`
          : `${build.stdout}\n${build.stderr}`,
      axiomsByTheorem: new Map(),
    };
  }
  const axioms = capture('lake', ['env', 'lean', 'syncproofs/axioms.lean'], {
    cwd: LEAN_DIR,
    env,
    timeoutMs: LEAN_BUILD_TIMEOUT_MS,
  });
  const output = `${axioms.stdout}\n${axioms.stderr}`;
  return {
    built: axioms.status === 0,
    output,
    axiomsByTheorem: parseLeanAxioms(output),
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

function spawnCapture(
  command: string,
  args: readonly string[],
  cwd: string,
  timeoutMs: number
): Promise<{ code: number | null; output: string }> {
  return new Promise((resolve) => {
    const child = spawn(command, [...args], {
      cwd,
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
  const apalache = resolveApalache(process.env);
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
    TLA_DIR,
    limits.timeoutMs
  );
  return parseTlcOutput(config, result.code, result.output);
}

export async function runTlcPool(
  configs: readonly string[],
  limits: TlcLimits = PULL_REQUEST_LIMITS
): Promise<readonly (TlcRun | { readonly error: string })[]> {
  const results: (TlcRun | { readonly error: string })[] = [];
  const queue = configs.map((config, index) => ({ config, index }));
  const lanes = Math.max(1, availableParallelism());
  await Promise.all(
    Array.from({ length: lanes }, async () => {
      for (let job = queue.shift(); job !== undefined; job = queue.shift()) {
        results[job.index] = await runTlc(job.config, limits);
      }
    })
  );
  return results;
}
