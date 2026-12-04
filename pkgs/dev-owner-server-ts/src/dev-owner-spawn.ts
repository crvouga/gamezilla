// @io-wall-ok process environment
import {
  type ChildProcess,
  execFileSync,
  type SpawnOptions,
  spawn,
} from 'node:child_process';
import { join } from 'node:path';
import { ownedBunArgs } from './dev-owner-command.cjs';
import {
  type OwnedProcess,
  ownerProcess,
  writeOwnerRecord,
} from './dev-owner-state';

const HOOK = join(import.meta.dirname, 'dev-owner-hook.cjs');
const GATE_STOP_ATTEMPTS = 100;
const children = new Set<ChildProcess>();

type GatedLaunch = {
  root: string;
  command: string;
  args: readonly string[];
  options: SpawnOptions;
  env: NodeJS.ProcessEnv;
};

function gatedEnvironment(options: SpawnOptions): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {
    DEV_OWNER_ROOT: process.env['DEV_OWNER_ROOT'],
    DEV_OWNER_BOOT: process.env['DEV_OWNER_BOOT'],
    ...(options.env ?? process.env),
  };
  env['NODE_OPTIONS'] =
    `${env['NODE_OPTIONS'] ?? ''} --require ${JSON.stringify(HOOK)}`;
  return env;
}

function gateStopped(pid: number): boolean {
  for (let attempt = 0; attempt < GATE_STOP_ATTEMPTS; attempt += 1) {
    const state = execFileSync('ps', ['-o', 'stat=', '-p', String(pid)], {
      encoding: 'utf8',
    });
    if (state.includes('T')) return true;
  }
  return false;
}

function recordGatedProcess(launch: GatedLaunch, pid: number): void {
  const row: OwnedProcess | undefined = ownerProcess(pid);
  if (!row) throw new Error('Launch gate disappeared before registration');
  writeOwnerRecord(launch.root, `pid-${pid}.json`, {
    ...row,
    root: launch.root,
    boot: launch.env['DEV_OWNER_BOOT'] ?? null,
    command: [launch.command, ...launch.args].join(' '),
    cwd: launch.options.cwd ?? process.cwd(),
    stamp: {
      DEV_OWNER_ROOT: launch.root,
      DEV_OWNER_BOOT: launch.env['DEV_OWNER_BOOT'],
    },
  });
}

function launchGated(launch: GatedLaunch): ChildProcess {
  const launchArgs = ownedBunArgs(launch.command, launch.args, HOOK);
  const child = spawn(
    '/bin/sh',
    [
      '-c',
      'kill -STOP $$; exec "$@"',
      'dev-owner-gate',
      launch.command,
      ...launchArgs,
    ],
    { ...launch.options, env: launch.env, detached: true }
  );
  children.add(child);
  child.once('close', () => children.delete(child));
  const pid = child.pid;
  if (pid === undefined) return child;
  if (!gateStopped(pid)) {
    child.kill('SIGKILL');
    throw new Error('Launch gate failed to stop');
  }
  recordGatedProcess(launch, pid);
  process.kill(pid, 'SIGCONT');
  return child;
}

export function spawnOwned(
  command: string,
  args: readonly string[],
  options: SpawnOptions = {}
): ChildProcess {
  const env = gatedEnvironment(options);
  const root = env['DEV_OWNER_ROOT'];
  if (!root) return spawn(command, [...args], options);
  return launchGated({ root, command, args, options, env });
}
