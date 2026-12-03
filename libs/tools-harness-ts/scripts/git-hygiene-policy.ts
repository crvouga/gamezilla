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

export function hygieneDecision(branch: HygieneBranch): HygieneDecision {
  const keep = (reason: string): HygieneDecision => ({
    reason,
    force: false,
  });
  if (branch.name === 'main') return keep('default branch');
  if (branch.worktree !== null)
    return keep(`worktree still attached: ${branch.worktree}`);
  if (branch.pulls.some((pull) => pull.state === 'OPEN'))
    return keep('open PR');
  if (branch.remoteSha !== null && branch.remoteSha !== branch.sha)
    return keep('local and remote heads differ');
  if (branch.integrated) return { reason: null, force: true };
  if (branch.archived && branch.idle) return { reason: null, force: true };
  if (branch.pulls.some((pull) => pull.state === 'CLOSED'))
    return keep('closed unmerged PR; explicit abandonment required');
  const proof = branch.pulls.some(
    (pull) =>
      pull.state === 'MERGED' &&
      pull.headRefOid === branch.sha &&
      pull.baseRefName === 'main' &&
      pull.mergeCommit !== null
  );
  if (!proof) return keep('no merged PR at this exact head targeting main');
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
