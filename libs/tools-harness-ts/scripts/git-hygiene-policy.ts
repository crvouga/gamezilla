export type HygienePull = {
  state: string;
  headRefOid: string;
  baseRefName: string;
  mergeCommit: { oid: string } | null;
};

export type HygieneBranch = {
  name: string;
  sha: string;
  worktree: string | null;
  pulls: readonly HygienePull[];
  mergeIncluded: boolean;
  integrated: boolean;
  archived: boolean;
  idle: boolean;
  remoteSha: string | null;
};

export const IDLE_DAYS = 1;

export type HygieneDecision = {
  reason: string | null;
  force: boolean;
};

function headBlockingReason(branch: HygieneBranch): string | undefined {
  if (branch.name === 'main') return 'default branch';
  if (branch.worktree !== null)
    return `worktree still attached: ${branch.worktree}`;
  if (branch.pulls.some((pull) => pull.state === 'OPEN')) return 'open PR';
  if (branch.remoteSha !== null && branch.remoteSha !== branch.sha)
    return 'local and remote heads differ';
  return undefined;
}

function mergedAtHeadToMain(branch: HygieneBranch): boolean {
  return branch.pulls.some(
    (pull) =>
      pull.state === 'MERGED' &&
      pull.headRefOid === branch.sha &&
      pull.baseRefName === 'main' &&
      pull.mergeCommit !== null
  );
}

export function hygieneDecision(branch: HygieneBranch): HygieneDecision {
  const keep = (reason: string): HygieneDecision => ({
    reason,
    force: false,
  });
  const blocking = headBlockingReason(branch);
  if (blocking !== undefined) return keep(blocking);
  if (branch.integrated) return { reason: null, force: true };
  if (branch.archived && branch.idle) return { reason: null, force: true };
  if (branch.pulls.some((pull) => pull.state === 'CLOSED'))
    return keep('closed unmerged PR; explicit abandonment required');
  if (!mergedAtHeadToMain(branch))
    return keep('no merged PR at this exact head targeting main');
  if (!branch.mergeIncluded)
    return keep('merge commit absent from origin/main');
  return { reason: null, force: true };
}

export function retentionReason(branch: HygieneBranch): string | null {
  return hygieneDecision(branch).reason;
}

export function githubRepository(remote: string): string {
  const match =
    /^(?:https:\/\/github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)([a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+?)(?:\.git)?$/u.exec(
      remote
    );
  if (!match?.[1]) throw new Error('Git hygiene requires a github.com origin');
  return match[1];
}
