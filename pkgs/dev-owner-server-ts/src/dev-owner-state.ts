// @io-wall-ok filesystem process
import { execFileSync } from 'node:child_process';
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { ownerEnvironments } from './dev-owner-environment';

export type Report = (line: string) => void;

export type OwnedProcess = {
  pid: number;
  ppid: number;
  pgid: number;
  identity: string;
  command: string;
  root: string | null;
  boot: string | null;
  cwd?: string;
};
export type OwnerBoot = {
  id: string;
  root: string;
  supervisor: OwnedProcess;
  launcher?: OwnedProcess | null;
  launchers?: OwnedProcess[];
};
export const ownerDir = (root: string) =>
  join(realpathSync(root), '.cache/dev-owner');

export function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function attemptReporting(
  report: Report,
  label: string,
  run: () => void
): void {
  try {
    run();
  } catch (error) {
    report(`[gc] ${label} failed: ${errorText(error)}\n`);
  }
}

function readPs(args: string[]): string {
  try {
    return execFileSync('ps', args, {
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
      timeout: 15000,
    });
  } catch {
    throw new Error('Ownership process snapshot failed; refusing cleanup');
  }
}
const psFields = 'pid=,ppid=,pgid=,stat=,lstart=,command=';
function parseRows(output: string): OwnedProcess[] {
  return output.split('\n').flatMap((line) => {
    const match = /^\s*(\d+)\s+(\d+)\s+(\d+)\s+(\S+)\s+(.{24})\s+(.*)$/.exec(
      line
    );
    if (!match || match[4]?.startsWith('Z')) return [];
    const raw = match[6] ?? '';
    return [
      {
        pid: Number(match[1]),
        ppid: Number(match[2]),
        pgid: Number(match[3]),
        identity: match[5] ?? '',
        command: raw,
        root: null,
        boot: null,
      },
    ];
  });
}
export function ownerProcess(pid: number): OwnedProcess | undefined {
  return parseRows(readPs(['-p', String(pid), '-o', psFields]))[0];
}
export function ownerParents(pid: number): OwnedProcess[] {
  const rows = parseRows(readPs(['axww', '-o', psFields]));
  const parents: OwnedProcess[] = [];
  let current = rows.find((row) => row.pid === pid);
  for (
    let step = 0;
    step < rows.length &&
    current &&
    current.pid > 1 &&
    !parents.some((row) => row.pid === current?.pid);
    step += 1
  ) {
    parents.push(current);
    current = rows.find((row) => row.pid === current?.ppid);
  }
  return parents;
}
export function processSnapshot(): OwnedProcess[] {
  const rows = parseRows(readPs(['axww', '-o', psFields]));
  const stamps = ownerEnvironments(
    rows.map((row) => row.pid).filter((pid) => pid > 1)
  );
  return rows.map((row) => {
    const stamp = stamps.get(row.pid);
    const cwd = stamp?.cwd;
    return {
      ...row,
      root: stamp?.root ?? null,
      boot: stamp?.boot ?? null,
      ...(cwd ? { cwd } : {}),
    };
  });
}

export function writeOwnerRecord(
  root: string,
  name: string,
  value: unknown
): void {
  const dir = ownerDir(root);
  mkdirSync(dir, { recursive: true });
  const path = join(dir, name);
  const temp = `${path}.${process.pid}.tmp`;
  writeFileSync(temp, JSON.stringify(value));
  renameSync(temp, path);
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isNullableString(value: unknown): value is string | null {
  return value === null || typeof value === 'string';
}

function hasOwnedProcessIdentity(value: Record<string, unknown>): boolean {
  return (
    typeof value['pid'] === 'number' &&
    typeof value['ppid'] === 'number' &&
    typeof value['pgid'] === 'number' &&
    typeof value['identity'] === 'string' &&
    typeof value['command'] === 'string'
  );
}

function hasOwnedProcessLinks(value: Record<string, unknown>): boolean {
  return (
    isNullableString(value['root']) &&
    isNullableString(value['boot']) &&
    (value['cwd'] === undefined || typeof value['cwd'] === 'string')
  );
}

export function isOwnedProcess(value: unknown): value is OwnedProcess {
  return (
    isRecord(value) &&
    hasOwnedProcessIdentity(value) &&
    hasOwnedProcessLinks(value)
  );
}

function isOwnedProcessOrNull(value: unknown): boolean {
  return value === null || isOwnedProcess(value);
}

function isOwnedProcessList(value: unknown): boolean {
  return Array.isArray(value) && value.every(isOwnedProcess);
}

export function isOwnerBoot(value: unknown): value is OwnerBoot {
  return (
    isRecord(value) &&
    typeof value['id'] === 'string' &&
    typeof value['root'] === 'string' &&
    isOwnedProcess(value['supervisor']) &&
    (value['launcher'] === undefined ||
      isOwnedProcessOrNull(value['launcher'])) &&
    (value['launchers'] === undefined || isOwnedProcessList(value['launchers']))
  );
}

export function ownerRecords<T>(
  root: string,
  prefix: string,
  isValid: (value: unknown) => value is T
): T[] {
  mkdirSync(ownerDir(root), { recursive: true });
  return readdirSync(ownerDir(root))
    .filter((name) => name.startsWith(prefix) && name.endsWith('.json'))
    .flatMap((name) => {
      try {
        const value: unknown = JSON.parse(
          readFileSync(join(ownerDir(root), name), 'utf8')
        );
        return isValid(value) ? [value] : [];
      } catch {
        return [];
      }
    });
}

export const ownerBootRecords = (root: string) =>
  ownerRecords(root, 'boot-', isOwnerBoot);

export const ownerProcessRecords = (root: string) =>
  ownerRecords(root, 'pid-', isOwnedProcess);

function ownerRecordMatches(
  previous: OwnedProcess | undefined,
  row: OwnedProcess,
  cwd: string
): boolean {
  return (
    previous !== undefined &&
    previous.boot === row.boot &&
    previous.cwd === cwd &&
    previous.command === row.command
  );
}

export function recordOwned(root: string, rows = processSnapshot()): void {
  const existing = ownerProcessRecords(root);
  for (const row of rows) {
    if (row.root !== root || row.pid <= 1 || row.command.startsWith('ps '))
      continue;
    const previous = existing.find((entry) => sameProcess(entry, row));
    const cwd = row.cwd ?? previous?.cwd ?? root;
    if (ownerRecordMatches(previous, row, cwd)) continue;
    writeOwnerRecord(root, `pid-${row.pid}.json`, {
      ...row,
      cwd,
      stamp: { DEV_OWNER_ROOT: root, DEV_OWNER_BOOT: row.boot },
    });
  }
}
export const sameProcess = (a: OwnedProcess, b: OwnedProcess) =>
  a.pid === b.pid && a.identity === b.identity;

export function bootAttended(boot: OwnerBoot, rows: OwnedProcess[]): boolean {
  const alive = (owner: OwnedProcess) =>
    rows.some((row) => sameProcess(row, owner));
  return (
    alive(boot.supervisor) &&
    (!boot.launcher || alive(boot.launcher)) &&
    (boot.launchers ?? []).every(alive)
  );
}

const OWNER_LOG_BYTES = 1_000_000;
function rotateOversizedLog(path: string): void {
  if (existsSync(path) && statSync(path).size > OWNER_LOG_BYTES)
    renameSync(path, `${path}.1`);
}
export function ownerLog(root: string): Report {
  const path = join(ownerDir(root), 'gc.log');
  const toStderr: Report = (line) => {
    process.stderr.write(line);
  };
  return (line) => {
    attemptReporting(toStderr, `prepare ${path}`, () => {
      mkdirSync(ownerDir(root), { recursive: true });
      rotateOversizedLog(path);
    });
    attemptReporting(toStderr, `append ${path}`, () => {
      appendFileSync(path, line);
    });
  };
}
