// @io-wall-ok process platform
import { execFileSync } from 'node:child_process';
import { parsePs } from './running-tasks';

export function descendantPids(
  rows: readonly { readonly pid: number; readonly ppid: number }[],
  rootPid: number
): readonly number[] {
  const children = new Map<number, number[]>();
  for (const row of rows) {
    const siblings = children.get(row.ppid) ?? [];
    siblings.push(row.pid);
    children.set(row.ppid, siblings);
  }
  const found = [rootPid];
  const seen = new Set(found);
  for (const pid of found) {
    for (const child of children.get(pid) ?? []) {
      if (seen.has(child)) continue;
      seen.add(child);
      found.push(child);
    }
  }
  return found.reverse();
}

type RunCommand = (file: string, args: readonly string[]) => void;

const runQuietly: RunCommand = (file, args) => {
  execFileSync(file, args, { stdio: 'ignore', windowsHide: true });
};

function attemptQuietly(action: () => void): boolean {
  try {
    action();
    return true;
  } catch {
    return false;
  }
}

export function killWindowsProcessTree(
  pid: number,
  run: RunCommand = runQuietly
): void {
  attemptQuietly(() => run('taskkill', ['/PID', String(pid), '/T', '/F']));
}

function descendantsOrSelf(pid: number): readonly number[] {
  try {
    const output = execFileSync('ps', ['-axo', 'pid=,ppid=,etime=,command='], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    return descendantPids(parsePs(output), pid);
  } catch {
    return [pid];
  }
}

export function killProcessTree(
  pid: number,
  signal: NodeJS.Signals,
  platform: NodeJS.Platform = process.platform
): void {
  if (platform === 'win32') {
    killWindowsProcessTree(pid);
    return;
  }
  for (const child of descendantsOrSelf(pid)) {
    attemptQuietly(() => process.kill(child, signal));
  }
  attemptQuietly(() => process.kill(-pid, signal));
}
