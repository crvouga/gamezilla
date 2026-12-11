// @io-wall-ok process environment

import { spawnSync } from 'node:child_process';
import { delimiter, join } from 'node:path';
import { FORMAL_DIR } from './paths';

export const RUN_TIMEOUT_MS = 300_000;

export type Captured = {
  readonly status: number | null;
  readonly output: string;
};

export function runTool(
  command: string,
  args: readonly string[],
  options: {
    readonly cwd: string;
    readonly env?: NodeJS.ProcessEnv;
    readonly timeoutMs?: number;
  }
): Captured {
  const result = spawnSync(command, [...args], {
    cwd: options.cwd,
    env: options.env ?? process.env,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    timeout: options.timeoutMs ?? RUN_TIMEOUT_MS,
    killSignal: 'SIGKILL',
    maxBuffer: 64 * 1024 * 1024,
  });
  const failure = result.error === undefined ? '' : String(result.error);
  return {
    status: result.status,
    output: `${result.stdout ?? ''}${result.stderr ?? ''}${failure}`,
  };
}

const toolHomes = new Map<string, string | null>();

export function toolHome(tool: string, override: string): string | null {
  const pinned = process.env[override];
  if (pinned !== undefined && pinned.length > 0) return pinned;
  const known = toolHomes.get(tool);
  if (known !== undefined) return known;
  const result = runTool('mise', ['where', tool], { cwd: FORMAL_DIR });
  const home = result.status === 0 ? result.output.trim() : '';
  const resolved = home.length > 0 ? home : null;
  toolHomes.set(tool, resolved);
  return resolved;
}

export function leanEnv(): NodeJS.ProcessEnv {
  const home = toolHome('http:lean', 'LEAN_HOME');
  const path = process.env['PATH'] ?? '';
  return home === null
    ? process.env
    : { ...process.env, PATH: `${join(home, 'bin')}${delimiter}${path}` };
}
