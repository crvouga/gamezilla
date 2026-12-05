export type CleanupBranch = { name: string; sha: string; protected: boolean };
export type CleanupPull = {
  branch: string;
  sha: string;
  state: string;
  merged: boolean;
  baseBranch: string;
  mergeSha: string | null;
};
export type BranchCleanupPort = {
  branches(): Promise<readonly CleanupBranch[]>;
  pulls(): Promise<readonly CleanupPull[]>;
  defaultBranch(): Promise<string>;
  compare(base: string, head: string): Promise<string>;
  head(branch: string): Promise<string>;
  committedAt(sha: string): Promise<number>;
  archive(branch: string, sha: string): Promise<void>;
  remove(branch: string, expectedSha: string): Promise<void>;
  now(): number;
};
export type CleanupReport = {
  eligible: string[];
  archived: string[];
  removed: string[];
  retained: { branch: string; reason: string }[];
};

export const IDLE_DAYS = 1;
const DAY_MS = 24 * 60 * 60 * 1000;

const integrated = (comparison: string) =>
  comparison === 'behind' || comparison === 'identical';

async function integration(
  port: BranchCleanupPort,
  base: string,
  shas: readonly string[]
): Promise<'merged' | 'unmerged' | 'unknown'> {
  let unknown = false;
  for (const sha of shas) {
    const comparison = await port.compare(base, sha);
    if (integrated(comparison)) return 'merged';
    unknown ||= comparison === 'unavailable';
  }
  return unknown ? 'unknown' : 'unmerged';
}

type Disposition =
  | { kind: 'retain'; reason: string }
  | { kind: 'remove' }
  | { kind: 'archive' };

function findMergedProof(
  related: readonly CleanupPull[],
  base: string,
  sha: string
): CleanupPull | undefined {
  return related.find(
    (pull) =>
      pull.merged &&
      pull.sha === sha &&
      pull.baseBranch === base &&
      pull.mergeSha !== null
  );
}

async function activeWithinWindow(
  port: BranchCleanupPort,
  sha: string
): Promise<boolean> {
  const idleMs = port.now() - (await port.committedAt(sha));
  return idleMs < IDLE_DAYS * DAY_MS;
}

async function disposition(
  port: BranchCleanupPort,
  branch: CleanupBranch,
  pulls: readonly CleanupPull[],
  base: string
): Promise<Disposition> {
  if (branch.protected || branch.name === base)
    return { kind: 'retain', reason: 'protected or default branch' };
  const related = pulls.filter((pull) => pull.branch === branch.name);
  if (related.some((pull) => pull.state === 'open'))
    return { kind: 'retain', reason: 'open PR' };
  const mergeSha = findMergedProof(related, base, branch.sha)?.mergeSha;
  const verdict = await integration(
    port,
    base,
    mergeSha ? [mergeSha, branch.sha] : [branch.sha]
  );
  if (verdict === 'unknown')
    return { kind: 'retain', reason: 'integration comparison unavailable' };
  const merged = verdict === 'merged';
  if (!merged && (await activeWithinWindow(port, branch.sha)))
    return {
      kind: 'retain',
      reason: `unmerged, no open PR, active within ${IDLE_DAYS} day`,
    };
  if ((await port.head(branch.name)) !== branch.sha)
    return { kind: 'retain', reason: 'head advanced during inventory' };
  return { kind: merged ? 'remove' : 'archive' };
}

export async function cleanupBranches(
  port: BranchCleanupPort,
  apply: boolean
): Promise<CleanupReport> {
  const branches = await port.branches();
  const pulls = await port.pulls();
  const base = await port.defaultBranch();
  const inventory = [];
  for (const branch of branches)
    inventory.push({
      branch,
      disposition: await disposition(port, branch, pulls, base),
    });
  const report: CleanupReport = {
    eligible: [],
    archived: [],
    removed: [],
    retained: [],
  };
  for (const { branch, disposition: decided } of inventory) {
    if (decided.kind === 'retain') {
      report.retained.push({ branch: branch.name, reason: decided.reason });
      continue;
    }
    report.eligible.push(branch.name);
    if (!apply) continue;
    if (decided.kind === 'archive') {
      await port.archive(branch.name, branch.sha);
      report.archived.push(branch.name);
    }
    await port.remove(branch.name, branch.sha);
    report.removed.push(branch.name);
  }
  return report;
}
