// @io-wall-ok process filesystem environment timers

import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { delimiter, join } from 'node:path';
import { removeTree } from '@pkgs/fs-server-ts/remove-tree';
import { required } from './required';

export const PACKAGE_ROOT = join(import.meta.dirname, '..');
export const FORMAL_DIR = join(PACKAGE_ROOT, 'formal');
export const LEAN_DIR = join(FORMAL_DIR, 'lean');
export const TLA_DIR = join(FORMAL_DIR, 'tla');
const CACHE_DIR = join(PACKAGE_ROOT, '.cache', 'tlc');

export const LEAN_VERSION = '4.36.0';
const LEAN_BUILD_TIMEOUT_MS = 180_000;
const TLC_TIMEOUT_MS = 240_000;

export const ALLOWED_LEAN_AXIOMS: ReadonlySet<string> = new Set([
  'propext',
  'Classical.choice',
  'Quot.sound',
]);

export const FORBIDDEN_LEAN_CONSTRUCTS = [
  'sorry',
  'admit',
  'axiom',
  'native_decide',
  'unsafe',
  'partial',
  'opaque',
  'implemented_by',
  'extern',
] as const;

export function forbiddenLeanConstructs(source: string): readonly string[] {
  const code = source.replace(/\/-[\s\S]*?-\//g, '').replace(/--.*$/gm, '');
  return FORBIDDEN_LEAN_CONSTRUCTS.filter((word) =>
    new RegExp(`(^|[^A-Za-z0-9_'.])${word}([^A-Za-z0-9_']|$)`, 'm').test(code)
  );
}

const MISE_ATTEMPTS = 3;
const resolvedTools = new Map<string, string | null>();

function miseWhere(tool: string): string | null {
  const known = resolvedTools.get(tool);
  if (known !== undefined) return known;
  let path: string | null = null;
  for (
    let attempt = 0;
    attempt < MISE_ATTEMPTS && path === null;
    attempt += 1
  ) {
    const result = spawnSync('mise', ['where', tool], {
      cwd: PACKAGE_ROOT,
      encoding: 'utf8',
    });
    const text = result.stdout.trim();
    if (result.status === 0 && text.length > 0) path = text;
  }
  resolvedTools.set(tool, path);
  return path;
}

function leanEnv(): NodeJS.ProcessEnv {
  const home = process.env['LEAN_HOME'] ?? miseWhere('http:lean');
  const bin = home === null ? '' : join(home, 'bin');
  const path = process.env['PATH'] ?? '';
  return {
    ...process.env,
    PATH: existsSync(bin) ? `${bin}${delimiter}${path}` : path,
  };
}

type Captured = { readonly code: number | null; readonly output: string };

function spawnCapture(
  command: string,
  args: readonly string[],
  options: {
    readonly cwd: string;
    readonly timeoutMs: number;
    readonly env?: NodeJS.ProcessEnv;
  }
): Promise<Captured> {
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
        required(withAxioms[1], 'withAxioms[1]'),
        required(withAxioms[2], 'withAxioms[2]')
          .split(',')
          .map((name) => name.trim())
          .filter((name) => name !== '')
      );
      continue;
    }
    const none = NO_AXIOMS_LINE.exec(line);
    if (none !== null) found.set(required(none[1], 'none[1]'), []);
  }
  return found;
}

export type LeanCheck = {
  readonly built: boolean;
  readonly output: string;
  readonly axiomsByTheorem: ReadonlyMap<string, readonly string[]>;
};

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
    ['env', 'lean', 'roomproofs/axioms.lean'],
    { cwd: LEAN_DIR, timeoutMs: LEAN_BUILD_TIMEOUT_MS, env }
  );
  return {
    built: axioms.code === 0,
    output: axioms.output,
    axiomsByTheorem: parseLeanAxioms(axioms.output),
  };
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
  const states =
    /(\d[\d,]*) states generated, (\d[\d,]*) distinct states found/.exec(
      output
    );
  const count = (text: string | undefined): number | null =>
    text === undefined ? null : Number(text.replaceAll(',', ''));
  return {
    config,
    exitCode,
    output,
    violated,
    statesGenerated: count(states?.[1]),
    distinctStates: count(states?.[2]),
  };
}

export type TlcLimits = {
  readonly heapMb: number;
  readonly timeoutMs: number;
};

const PULL_REQUEST_LIMITS: TlcLimits = {
  heapMb: 1024,
  timeoutMs: TLC_TIMEOUT_MS,
};

export const NIGHTLY_LIMITS: TlcLimits = {
  heapMb: 3072,
  timeoutMs: 25 * 60_000,
};

export const TLA_ROOT_MODULE = 'room.tla';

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
      '-lncheck',
      'final',
      '-workers',
      '1',
      '-config',
      config,
      '-metadir',
      metadir,
      TLA_ROOT_MODULE,
    ],
    { cwd: TLA_DIR, timeoutMs: limits.timeoutMs }
  );
  removeTree(metadir, { whenLocked: 'leave' });
  return parseTlcOutput(config, result.code, result.output);
}

export async function runTlcPool(
  configs: readonly string[],
  limits: TlcLimits = PULL_REQUEST_LIMITS
): Promise<readonly (TlcRun | { readonly error: string })[]> {
  const results: (TlcRun | { readonly error: string })[] = [];
  const queue = configs.entries();
  const lanes = Math.max(1, availableParallelism() - 1);
  await Promise.all(
    Array.from({ length: lanes }, async () => {
      for (const [index, config] of queue) {
        results[index] = await runTlc(config, limits);
      }
    })
  );
  return results;
}
