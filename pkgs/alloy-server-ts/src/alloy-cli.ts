// @io-wall-ok filesystem process environment

import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { CommandResult } from '@pkgs/alloy-shared-ts/receipt';
import { parseReceipt, solutionSummary } from '@pkgs/alloy-shared-ts/receipt';
import type { SigInfo } from '@pkgs/alloy-shared-ts/sigs';
import { modelSigs } from '@pkgs/alloy-shared-ts/sigs';
import { removeTree } from '@pkgs/fs-server-ts/remove-tree';
import { javaCommand } from './java-command';

export const ALLOY_TIMEOUT_MS = 120_000;

const INSTALL_HINT =
  'run `mise install` (Alloy 6 and Java are pinned in mise.toml), or set ALLOY_JAR and JAVA_HOME';

type Toolchain = { readonly java: string; readonly jar: string };

function onceLazy<T>(make: () => T): () => T {
  let made: { readonly value: T } | null = null;
  return () => {
    made ??= { value: make() };
    return made.value;
  };
}

function miseWhere(tool: string): string | null {
  const result = spawnSync('mise', ['where', tool], { encoding: 'utf8' });
  if (result.status !== 0 || typeof result.stdout !== 'string') return null;
  const dir = result.stdout.trim();
  return dir.length === 0 ? null : dir;
}

function resolveJar(): string {
  const fromEnv = process.env['ALLOY_JAR'];
  const dir = fromEnv === undefined ? miseWhere('http:alloy') : null;
  const jar = fromEnv ?? (dir === null ? null : join(dir, 'alloy.jar'));
  if (jar === null || !existsSync(jar)) {
    throw new Error(
      `alloy: no Alloy jar${jar === null ? '' : ` at ${jar}`} — ${INSTALL_HINT}`
    );
  }
  return jar;
}

function resolveJava(): string {
  const home = process.env['JAVA_HOME'];
  const explicit =
    home === undefined || home.length === 0 ? null : join(home, 'bin', 'java');
  const dir = explicit === null ? miseWhere('java') : null;
  return javaCommand(
    {
      explicit,
      managed: dir === null ? null : join(dir, 'bin', 'java'),
      onPath: Bun.which('java'),
    },
    existsSync
  );
}

function buildToolchain(): Toolchain {
  return { jar: resolveJar(), java: resolveJava() };
}

export const alloyToolchain: () => Toolchain = onceLazy(buildToolchain);

export type ExecAlloyOptions = {
  readonly source: string;
  readonly name: string;
  readonly workDir?: string;
  readonly command?: string;
};

export type ExecAlloyResult = {
  readonly commands: readonly CommandResult[];
  readonly sigs: readonly SigInfo[];
};

function alloyMessage(stderr: string): string {
  return stderr
    .split('\n')
    .filter((line) => !/^\s+at\s/.test(line))
    .join('\n')
    .trim();
}

function withInstance(command: CommandResult, outDir: string): CommandResult {
  const file = join(outDir, `${command.name}-solution-0.txt`);
  if (!command.sat || !existsSync(file)) return command;
  return { ...command, instance: solutionSummary(readFileSync(file, 'utf8')) };
}

function runJvm(options: ExecAlloyOptions, dir: string): ExecAlloyResult {
  const { java, jar } = alloyToolchain();
  const file = join(dir, `${options.name.replace(/[^\w.-]+/g, '-')}.als`);
  const outDir = join(dir, 'out');
  writeFileSync(file, options.source);
  const result = spawnSync(
    java,
    [
      '-Djava.awt.headless=true',
      '-jar',
      jar,
      'exec',
      '--force',
      '--quiet',
      '--type',
      'text',
      '--output',
      outDir,
      ...(options.command === undefined ? [] : ['--command', options.command]),
      file,
    ],
    { encoding: 'utf8', timeout: ALLOY_TIMEOUT_MS, maxBuffer: 64 * 1024 * 1024 }
  );
  if (result.error !== undefined || result.signal !== null) {
    const why =
      result.signal === null
        ? String(result.error)
        : `killed by ${result.signal}`;
    throw new Error(
      `alloy exec ${file} did not finish within ${String(ALLOY_TIMEOUT_MS / 1000)} s (${why})`
    );
  }
  const receipt = join(outDir, 'receipt.json');
  if (result.status !== 0 || !existsSync(receipt)) {
    throw new Error(
      [
        `alloy exec ${file} failed (exit ${String(result.status)}):`,
        alloyMessage(result.stderr),
        result.stdout.trim(),
      ]
        .filter((part) => part.length > 0)
        .join('\n')
    );
  }
  const parsed = parseReceipt(JSON.parse(readFileSync(receipt, 'utf8')));
  return {
    commands: parsed.commands.map((command) => withInstance(command, outDir)),
    sigs: modelSigs(parsed.sigs, options.source),
  };
}

export function execAlloy(options: ExecAlloyOptions): ExecAlloyResult {
  if (options.workDir !== undefined) {
    mkdirSync(options.workDir, { recursive: true });
    return runJvm(options, options.workDir);
  }
  const dir = mkdtempSync(join(tmpdir(), 'alloy-'));
  try {
    return runJvm(options, dir);
  } finally {
    removeTree(dir, { whenLocked: 'leave' });
  }
}

const PROBE = 'alloy_sigs_probe';

export function probeSigs(options: {
  readonly source: string;
  readonly name: string;
  readonly workDir?: string;
}): readonly SigInfo[] {
  return execAlloy({
    ...options,
    source: `${options.source}\nrun ${PROBE} {} for 0\n`,
    command: PROBE,
  }).sigs;
}
