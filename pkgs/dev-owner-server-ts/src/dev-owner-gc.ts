// @io-wall-ok timers filesystem process
import { realpathSync } from 'node:fs';
import { stopDevResources } from './dev-owner-resources';
import {
  attemptReporting,
  bootAttended,
  type OwnedProcess,
  type OwnerBoot,
  ownerBootRecords,
  ownerProcessRecords,
  processSnapshot,
  type Report,
  sameProcess,
} from './dev-owner-state';

const toStdout: Report = (line) => {
  process.stdout.write(line);
};

type Selection = {
  root: string;
  rows: OwnedProcess[];
  ledger: OwnedProcess[];
  excluded: Set<number>;
  live: Set<string>;
  intentional: boolean;
  onlyBoot?: string | undefined;
};

const LEGACY_PROCESS_COMMAND =
  /(?:bun|node|tsx|pnpm|npm|esbuild|vite|next|expo|java|postgres|ffmpeg|chrom)/i;

function isOutOfScope(context: Selection, row: OwnedProcess): boolean {
  return (
    context.excluded.has(row.pid) ||
    (row.root !== null && row.root !== context.root)
  );
}

function isUnownedLaunchGate(
  row: OwnedProcess,
  record: OwnedProcess | undefined
): boolean {
  return row.command.includes('dev-owner-gate') && row.root === null && !record;
}

function isBootFilteredOut(context: Selection, boot: string | null): boolean {
  if (context.onlyBoot !== undefined && boot !== context.onlyBoot) return true;
  return !context.intentional && boot !== null && context.live.has(boot);
}

function belongsToRoot(
  context: Selection,
  row: OwnedProcess,
  record: OwnedProcess | undefined
): boolean {
  const legacy =
    row.command.includes(`${context.root}/`) &&
    LEGACY_PROCESS_COMMAND.test(row.command);
  return row.root === context.root || record?.root === context.root || legacy;
}

function candidates(context: Selection): Map<number, OwnedProcess> {
  const selected = new Map<number, OwnedProcess>();
  for (const row of context.rows) {
    const record = context.ledger.find((entry) => sameProcess(entry, row));
    if (isOutOfScope(context, row) || isUnownedLaunchGate(row, record))
      continue;
    const boot = row.boot ?? record?.boot ?? null;
    if (
      isBootFilteredOut(context, boot) ||
      !belongsToRoot(context, row, record)
    )
      continue;
    selected.set(row.pid, { ...row, boot });
  }
  return selected;
}

function pendingBoots(
  root: string,
  rows: OwnedProcess[],
  boots: OwnerBoot[]
): Set<string> {
  const pending = new Set<string>();
  for (const row of rows) {
    if (
      row.root !== root ||
      !row.boot ||
      boots.some((boot) => boot.id === row.boot)
    )
      continue;
    const launcher = /^launcher-(\d+)-(.+)$/.exec(row.boot);
    if (!launcher) continue;
    const parent = rows.find((entry) => entry.pid === Number(launcher[1]));
    if (parent?.identity.replace(/[^a-zA-Z0-9]/g, '') === launcher[2])
      pending.add(row.boot);
  }
  return pending;
}

function ancestorPids(rows: OwnedProcess[]): Set<number> {
  const excluded = new Set([process.pid, 0, 1]);
  let ancestor = rows.find((row) => row.pid === process.pid);
  for (
    let step = 0;
    step < rows.length && ancestor && !excluded.has(ancestor.ppid);
    step += 1
  ) {
    const parentPid = ancestor.ppid;
    excluded.add(parentPid);
    ancestor = rows.find((row) => row.pid === parentPid);
  }
  return excluded;
}

function addDescendants(
  selected: Map<number, OwnedProcess>,
  rows: OwnedProcess[],
  root: string,
  excluded: Set<number>
): void {
  for (const parent of selected.values()) {
    for (const row of rows) {
      if (
        row.ppid !== parent.pid ||
        excluded.has(row.pid) ||
        selected.has(row.pid)
      )
        continue;
      if (row.root !== null && row.root !== root) continue;
      selected.set(row.pid, { ...row, boot: parent.boot });
    }
  }
}

function selectOwned(
  root: string,
  rows: OwnedProcess[],
  intentional: boolean,
  onlyBoot?: string
): OwnedProcess[] {
  const boots = ownerBootRecords(root);
  const live = new Set(
    boots.filter((boot) => bootAttended(boot, rows)).map((boot) => boot.id)
  );
  for (const boot of pendingBoots(root, rows, boots)) live.add(boot);
  const excluded = ancestorPids(rows);
  const selected = candidates({
    root,
    rows,
    ledger: ownerProcessRecords(root),
    excluded,
    live,
    intentional,
    onlyBoot,
  });
  addDescendants(selected, rows, root, excluded);
  return childrenFirst([...selected.values()]);
}

function childrenFirst(rows: OwnedProcess[]): OwnedProcess[] {
  const byPid = new Map(rows.map((row) => [row.pid, row]));
  const depth = (row: OwnedProcess) => {
    const seen = new Set<number>();
    let parent = byPid.get(row.ppid);
    for (
      let step = 0;
      step < rows.length && parent && !seen.has(parent.pid);
      step += 1
    ) {
      seen.add(parent.pid);
      parent = byPid.get(parent.ppid);
    }
    return seen.size;
  };
  return rows.sort((a, b) => depth(b) - depth(a));
}

function isOwnedBy(
  member: OwnedProcess,
  targets: Map<number, OwnedProcess>
): boolean {
  const target = targets.get(member.pid);
  return (
    target !== undefined &&
    (member.root === null || member.root === target.root)
  );
}

function signalGroups(
  rows: OwnedProcess[],
  signal: NodeJS.Signals,
  current: OwnedProcess[],
  report: Report
): void {
  const targets = new Map(rows.map((row) => [row.pid, row]));
  const groups = new Set(
    rows.map((row) => row.pgid).filter((pgid) => pgid > 1)
  );
  for (const group of groups) {
    const members = current.filter((row) => row.pgid === group);
    if (!members.length || !members.every((row) => isOwnedBy(row, targets)))
      continue;
    attemptReporting(report, `${signal} group=${group}`, () => {
      process.kill(-group, signal);
    });
  }
}

function signalRows(
  rows: OwnedProcess[],
  signal: NodeJS.Signals,
  current: OwnedProcess[],
  report: Report
): void {
  signalGroups(rows, signal, current, report);
  for (const row of rows) {
    const now = current.find((entry) => sameProcess(entry, row));
    if (!now || (now.root !== null && now.root !== row.root)) continue;
    report(
      `[gc] ${signal} pid=${row.pid} boot=${row.boot ?? 'legacy'} ${row.command}\n`
    );
    attemptReporting(report, `${signal} pid=${row.pid}`, () => {
      process.kill(row.pid, signal);
    });
  }
}

function pidAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

async function waitForRowsExit(rows: readonly OwnedProcess[]): Promise<void> {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    if (!rows.some((row) => pidAlive(row.pid))) return;
    await Bun.sleep(50);
  }
}

export async function gcDevOwner(
  checkout: string,
  intentional = false,
  onlyBoot?: string,
  report: Report = toStdout
): Promise<void> {
  const root = realpathSync(checkout);
  const snapshot = processSnapshot();
  const rows = selectOwned(root, snapshot, intentional, onlyBoot);
  const liveBoots = ownerBootRecords(root)
    .filter((boot) => bootAttended(boot, snapshot))
    .map((boot) => boot.id);
  const eligible = (id: string) =>
    (onlyBoot === undefined || id === onlyBoot) &&
    (intentional || !liveBoots.includes(id));
  if (!rows.length) {
    stopDevResources(root, eligible, report);
    return;
  }
  signalRows(rows, 'SIGTERM', snapshot, report);
  await waitForRowsExit(rows);
  const remaining = processSnapshot();
  const targets = [
    ...new Map(
      [...rows, ...selectOwned(root, remaining, intentional, onlyBoot)].map(
        (row) => [row.pid, row]
      )
    ).values(),
  ];
  signalRows(targets, 'SIGKILL', remaining, report);
  stopDevResources(root, eligible, report);
}
