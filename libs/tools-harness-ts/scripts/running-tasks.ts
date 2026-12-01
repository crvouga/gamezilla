// @io-wall-ok filesystem process
import { execFileSync } from 'node:child_process';
import { readlinkSync } from 'node:fs';
import { relative } from 'node:path';
import { slashPath } from '@pkgs/os-shared-ts/slash-path';

export type PsRow = {
  readonly pid: number;
  readonly ppid: number;
  readonly elapsed: string;
  readonly command: string;
};

export type RunningTask = {
  readonly pid: number;
  readonly elapsed: string;
  readonly command: string;
};

export function parsePs(output: string): PsRow[] {
  const rows: PsRow[] = [];
  for (const line of output.split('\n')) {
    const match = /^\s*(\d+)\s+(\d+)\s+(\S+)\s+(.*)$/.exec(line);
    if (match === null) continue;
    rows.push({
      pid: Number.parseInt(match[1] ?? '', 10),
      ppid: Number.parseInt(match[2] ?? '', 10),
      elapsed: match[3] ?? '',
      command: (match[4] ?? '').trim(),
    });
  }
  return rows;
}

function isTurboRun(command: string): boolean {
  return /(^|\/)turbo(\s|$)/.test(command) && /\srun(\s|$)/.test(command);
}

export function runningTasks(
  rows: readonly PsRow[],
  rootPid: number
): RunningTask[] {
  const children = new Map<number, PsRow[]>();
  for (const row of rows) {
    const siblings = children.get(row.ppid) ?? [];
    siblings.push(row);
    children.set(row.ppid, siblings);
  }
  const tasks: RunningTask[] = [];
  const root = rows.find((row) => row.pid === rootPid);
  const queue: PsRow[] = root === undefined ? [] : [root];
  for (let next = queue.shift(); next !== undefined; next = queue.shift()) {
    const kids = children.get(next.pid) ?? [];
    const innermostTurbo =
      isTurboRun(next.command) && !kids.some((kid) => isTurboRun(kid.command));
    if (innermostTurbo) {
      for (const kid of kids) {
        tasks.push({
          pid: kid.pid,
          elapsed: kid.elapsed,
          command: kid.command,
        });
      }
    } else {
      queue.push(...kids);
    }
  }
  return tasks;
}

export function formatRunningTasks(
  tasks: readonly (RunningTask & { readonly dir: string | null })[]
): string {
  if (tasks.length === 0) {
    return 'turbo-ci-run: no task was running at the deadline (turbo itself was stuck, or between tasks).';
  }
  const lines = tasks.map(
    (task) =>
      `  ${task.elapsed.padStart(8)}  ${task.dir ?? '?'}  ${task.command}`
  );
  return [
    'turbo-ci-run: tasks still running at the deadline (elapsed, package, command):',
    ...lines,
  ].join('\n');
}

function cwdOf(pid: number, repoRoot: string): string | null {
  let cwd: string | null = null;
  try {
    cwd = readlinkSync(`/proc/${String(pid)}/cwd`);
  } catch {
    try {
      const out = execFileSync(
        'lsof',
        ['-a', '-d', 'cwd', '-p', String(pid), '-Fn'],
        { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }
      );
      const line = out.split('\n').find((l) => l.startsWith('n'));
      cwd = line === undefined ? null : line.slice(1);
    } catch {
      cwd = null;
    }
  }
  if (cwd === null) return null;
  const rel = slashPath(relative(repoRoot, cwd));
  return rel === '' ? '//' : rel;
}

export function describeRunningTasks(
  rootPid: number,
  repoRoot: string
): string {
  let output: string;
  try {
    output = execFileSync('ps', ['-axo', 'pid=,ppid=,etime=,command='], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      maxBuffer: 8 * 1024 * 1024,
    });
  } catch (error) {
    return `turbo-ci-run: could not list running tasks (${String(error)}).`;
  }
  const tasks = runningTasks(parsePs(output), rootPid).map((task) => ({
    ...task,
    dir: cwdOf(task.pid, repoRoot),
  }));
  return formatRunningTasks(tasks);
}
