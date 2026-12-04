// @io-wall-ok timers filesystem process environment
import { Database } from 'bun:sqlite';
import type { ChildProcess } from 'node:child_process';
import {
  appendFileSync,
  closeSync,
  mkdirSync,
  openSync,
  realpathSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { gcDevOwner } from './dev-owner-gc';
import { spawnOwned } from './dev-owner-spawn';
import {
  bootAttended,
  isOwnedProcess,
  type OwnedProcess,
  ownerBootRecords,
  ownerDir,
  ownerLog,
  ownerProcess,
  processSnapshot,
  type Report,
  sameProcess,
  writeOwnerRecord,
} from './dev-owner-state';

const STOP_SIGNALS = ['SIGINT', 'SIGTERM', 'SIGHUP'] as const;
const ORPHAN_POLL_MS = 1000;
const LEASE_RELEASE_POLL_MS = 100;
const LEASE_RELEASE_POLLS = 50;

function acquire(lease: Database): boolean {
  try {
    lease.run('BEGIN EXCLUSIVE');
    return true;
  } catch {
    return false;
  }
}

function heldByAbandonedBoot(root: string): boolean {
  const rows = processSnapshot();
  return ownerBootRecords(root).some(
    (boot) =>
      rows.some((row) => sameProcess(row, boot.supervisor)) &&
      !bootAttended(boot, rows)
  );
}

async function admit(root: string, report: Report): Promise<Database | null> {
  const lease = new Database(join(ownerDir(root), 'lease.sqlite'), {
    create: true,
  });
  if (acquire(lease)) return lease;
  if (heldByAbandonedBoot(root)) {
    report('[dev] Stopping the boot an earlier launch left behind.\n');
    await gcDevOwner(root, false, undefined, report);
    for (let poll = 0; poll < LEASE_RELEASE_POLLS; poll += 1) {
      if (acquire(lease)) return lease;
      await Bun.sleep(LEASE_RELEASE_POLL_MS);
    }
  }
  lease.close();
  return null;
}

export type SuperviseOptions = {
  readonly env?: NodeJS.ProcessEnv;
  readonly logPath?: string;
  readonly appendLog?: boolean;
  readonly onReuse?: () => void;
};

function bootIdentity(supervisor: OwnedProcess): string {
  return (
    process.env['DEV_OWNER_BOOT'] ??
    `${process.pid}-${supervisor.identity.replace(/[^a-zA-Z0-9]/g, '')}`
  );
}

function parseLauncher(text: string | undefined): OwnedProcess | null {
  if (!text) return null;
  const value: unknown = JSON.parse(text);
  if (value === null || isOwnedProcess(value)) return value;
  throw new Error('DEV_OWNER_LAUNCHER is not an owned process stamp');
}

function parseLaunchers(text: string | undefined): OwnedProcess[] {
  const value: unknown = JSON.parse(text ?? '[]');
  if (Array.isArray(value) && value.every(isOwnedProcess)) return value;
  throw new Error('DEV_OWNER_LAUNCHERS is not a list of owned process stamps');
}

function bootEnvironment(
  root: string,
  boot: string,
  extraEnv: NodeJS.ProcessEnv
): NodeJS.ProcessEnv {
  return {
    ...process.env,
    ...extraEnv,
    DEV_OWNER_ROOT: root,
    DEV_OWNER_BOOT: boot,
  };
}

function startChild(
  command: string,
  args: readonly string[],
  env: NodeJS.ProcessEnv,
  logPath: string | undefined
): ChildProcess {
  const cwd = process.cwd();
  if (logPath === undefined)
    return spawnOwned(command, args, { cwd, env, stdio: 'inherit' });
  const log = openSync(logPath, 'a');
  try {
    return spawnOwned(command, args, { cwd, env, stdio: ['ignore', log, log] });
  } finally {
    closeSync(log);
  }
}

function awaitExit(child: ChildProcess): Promise<number> {
  return new Promise((resolve, reject) => {
    child.once('error', reject);
    child.once('exit', (code) => resolve(code ?? 1));
  });
}

function createBootStop(root: string, boot: string) {
  const report = ownerLog(root);
  const collect = (reason: string) => {
    report(`[dev] boot=${boot} stopping: ${reason}\n`);
    return gcDevOwner(root, true, boot, report);
  };
  let stopping: Promise<void> | undefined;
  return {
    stop: (reason: string): void => {
      stopping ??= collect(reason);
    },
    settle: (): Promise<void> => stopping ?? collect('command exited'),
  };
}

function watchLauncherParent(
  parent: number,
  stop: (reason: string) => void
): () => void {
  const timer = setInterval(() => {
    if (process.ppid === parent) return;
    clearInterval(timer);
    stop('launcher exited');
  }, ORPHAN_POLL_MS);
  return () => clearInterval(timer);
}

async function runBoot(
  root: string,
  command: string,
  args: readonly string[],
  { env: extraEnv = {}, logPath }: SuperviseOptions
): Promise<number> {
  const supervisor = ownerProcess(process.pid);
  if (!supervisor) throw new Error('Cannot identify supervisor');
  const boot = bootIdentity(supervisor);
  const launcher = parseLauncher(process.env['DEV_OWNER_LAUNCHER']);
  writeOwnerRecord(root, `boot-${boot}.json`, {
    id: boot,
    root,
    supervisor,
    launcher,
    launchers: parseLaunchers(process.env['DEV_OWNER_LAUNCHERS']),
  });
  const env = bootEnvironment(root, boot, extraEnv);
  const watchdog = spawnOwned(
    process.execPath,
    [join(import.meta.dirname, 'dev-owner-watch.ts')],
    { cwd: root, env, stdio: 'inherit' }
  );
  const child = startChild(command, args, env, logPath);
  const done = awaitExit(child);
  const stopper = createBootStop(root, boot);
  for (const signal of STOP_SIGNALS) process.on(signal, stopper.stop);
  const parent = process.ppid;
  const launcherWatch =
    launcher?.pid === parent
      ? watchLauncherParent(parent, stopper.stop)
      : undefined;
  try {
    return await done;
  } finally {
    launcherWatch?.();
    await stopper.settle();
    watchdog.kill('SIGTERM');
    for (const signal of STOP_SIGNALS) process.off(signal, stopper.stop);
  }
}

export async function superviseDev(
  checkout: string,
  command: string,
  args: readonly string[],
  options: SuperviseOptions = {}
): Promise<number> {
  const root = realpathSync(checkout);
  mkdirSync(ownerDir(root), { recursive: true });
  const { logPath } = options;
  const report: Report = (line) => {
    if (logPath) appendFileSync(logPath, line);
    else process.stdout.write(line);
  };
  const lease = await admit(root, report);
  if (!lease) {
    report('[dev] This checkout already has a live boot; reusing it.\n');
    options.onReuse?.();
    return 0;
  }
  try {
    if (logPath && !options.appendLog) writeFileSync(logPath, '');
    await gcDevOwner(root, false, undefined, report);
    return await runBoot(root, command, args, options);
  } finally {
    lease.close();
  }
}
