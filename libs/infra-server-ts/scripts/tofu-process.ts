// @io-wall-ok timers process environment

import type { ConftestRunner } from '@libs/infra-shared-ts/plan-policy';
import { providerInstallIsTransient } from '@libs/infra-shared-ts/plan-retry';
import { redactInfraOutput } from '@libs/infra-shared-ts/redact-output';
import {
  mayPrintToolStdout,
  toolDeadline,
} from '@libs/infra-shared-ts/tofu-process-policy';
import { writeLine } from './stdout-line';

export type ToolResult = {
  readonly status: number;
  readonly stdout: string;
  readonly stderr: string;
};

const resolved = new Map<string, readonly string[]>();

export function pinnedTool(bin: string): string[] {
  let cmd = resolved.get(bin);
  if (cmd === undefined) {
    const which = Bun.spawnSync(['mise', 'which', bin], {
      stdout: 'pipe',
      stderr: 'ignore',
      timeout: 20_000,
      killSignal: 'SIGKILL',
    });
    const path = which.stdout.toString().trim();
    cmd =
      which.exitCode === 0 && path.length > 0
        ? [path]
        : ['mise', 'exec', '--', bin];
    resolved.set(bin, cmd);
  }
  return [...cmd];
}

function toolOperation(bin: string, args: readonly string[]): string {
  return args.find((arg) => !arg.startsWith('-')) ?? bin;
}

function deadlineNote(timeout: number | undefined): string {
  return timeout === undefined ? '' : ` (deadline ${timeout}ms)`;
}

function stdinOption(stdin: string | undefined): 'ignore' | Buffer {
  return stdin === undefined ? 'ignore' : Buffer.from(stdin);
}

function decodeOutput(output: Buffer | undefined): string {
  return output?.toString() ?? '';
}

export function spawnTool(
  bin: string,
  args: readonly string[],
  options: { env: Record<string, string>; stdin?: string; capture?: boolean }
): ToolResult {
  const operation = toolOperation(bin, args);
  const label = `${bin} ${operation}`;
  const timeout = operation === 'apply' ? undefined : 180_000;
  writeLine(`[infra] ${label}: started${deadlineNote(timeout)}`);
  const env = { ...process.env, ...options.env };
  const result = Bun.spawnSync([...pinnedTool(bin), ...args], {
    env,
    ...toolDeadline(operation),
    stdin: stdinOption(options.stdin),
    stdout: 'pipe',
    stderr: 'pipe',
  });
  const stdout = decodeOutput(result.stdout);
  const stderr = decodeOutput(result.stderr);
  const safe = (text: string) => redactInfraOutput(text, env);
  if (options.capture !== true) {
    if (mayPrintToolStdout(operation, false))
      process.stdout.write(safe(stdout));
    process.stderr.write(safe(stderr));
  }
  if (result.exitedDueToTimeout) {
    if (mayPrintToolStdout(operation, options.capture === true))
      process.stderr.write(safe(stdout));
    process.stderr.write(safe(stderr));
    throw new Error(`${label} exceeded ${timeout}ms`);
  }
  writeLine(`[infra] ${label}: exited ${result.exitCode}`);
  return {
    status: result.exitCode,
    stdout,
    stderr: safe(stderr),
  };
}

export function tofu(
  args: readonly string[],
  env: Record<string, string>
): number {
  return spawnTool('tofu', args, { env }).status;
}

const INIT_ATTEMPTS = 4;
const INIT_RETRY_WAIT_MS = 15_000;

export async function tofuInit(
  args: readonly string[],
  env: Record<string, string>
): Promise<number> {
  for (let attempt = 1; attempt < INIT_ATTEMPTS; attempt += 1) {
    const result = spawnTool('tofu', args, { env });
    if (result.status === 0) return 0;
    const output = `${result.stdout}${result.stderr}`;
    if (!providerInstallIsTransient(output)) return result.status;
    console.error(
      `[infra] tofu init: provider download failed, retrying (${String(attempt)})`
    );
    await Bun.sleep(INIT_RETRY_WAIT_MS * attempt);
  }
  return spawnTool('tofu', args, { env }).status;
}

export const conftest: ConftestRunner = ({ args, stdin }) =>
  spawnTool('conftest', args, { env: {}, stdin, capture: true });

export function fail(message: string): never {
  console.error(`[infra] ${message}`);
  process.exit(1);
}
