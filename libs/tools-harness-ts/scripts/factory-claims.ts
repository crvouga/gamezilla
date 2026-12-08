import {
  activeClaim,
  type Claim,
  type ClaimKind,
  claimComment,
  claimOf,
  expiredClaimIds,
  isLive,
  leaseEnd,
} from './factory-claim-records';
import type { FactoryGitHub } from './factory-github';
import {
  provenanceTrailers,
  type WorkerProvenance,
} from './factory-provenance';

export type ClaimRequest = {
  readonly kind: ClaimKind;
  readonly target: number;
  readonly branch: string;
  readonly worker: string;
  readonly base: string;
  readonly leaseMinutes: number;
  readonly claimedLabel: string;
  readonly now: Date;
  readonly provenance?: WorkerProvenance;
};

export type HeldClaim = {
  readonly claim: Claim;
  readonly commentId: number;
};

export async function acquireClaim(
  gh: FactoryGitHub,
  request: ClaimRequest
): Promise<HeldClaim | undefined> {
  const existing = activeClaim(await gh.comments(request.target), request.now);
  if (existing !== undefined) return undefined;
  const base = await gh.branchHead(request.base);
  if (base === undefined)
    throw new Error(`base branch ${request.base} does not exist`);
  const trailers =
    request.provenance === undefined
      ? [`Factory-Worker: ${request.worker}`]
      : provenanceTrailers(request.worker, request.provenance);
  const sha = await gh.createCommit({
    message: `factory: claim ${request.kind} #${String(request.target)}\n\n${trailers.join('\n')}`,
    tree: base.tree,
    parents: [base.sha],
  });
  if ((await gh.createBranch(request.branch, sha)) === 'exists')
    return undefined;
  const claim: Claim = {
    worker: request.worker,
    kind: request.kind,
    target: request.target,
    claim: sha,
    branch: request.branch,
    expires_at: leaseEnd(request.now, request.leaseMinutes),
    status: 'active',
    ...(request.provenance === undefined
      ? {}
      : {
          platform: request.provenance.platform,
          cli: request.provenance.cli,
          model: request.provenance.model,
          vendor: request.provenance.vendor,
        }),
  };
  try {
    const commentId = await gh.createComment(
      request.target,
      claimComment(claim)
    );
    await gh.addLabels(request.target, [request.claimedLabel]);
    return { claim, commentId };
  } catch (error) {
    await gh.deleteBranch(request.branch);
    throw error;
  }
}

export type ClaimCheck =
  | { readonly ok: true; readonly claim: Claim }
  | { readonly ok: false; readonly reason: string };

export async function verifyClaim(
  gh: FactoryGitHub,
  held: HeldClaim,
  now: Date
): Promise<ClaimCheck> {
  const comment = await gh.comment(held.commentId);
  const claim = comment === undefined ? undefined : claimOf(comment);
  if (claim === undefined || claim.claim !== held.claim.claim)
    return { ok: false, reason: 'the claim comment is gone or was altered' };
  if (claim.worker !== held.claim.worker)
    return { ok: false, reason: `the claim belongs to ${claim.worker}` };
  const expired = expiredClaimIds(await gh.comments(held.claim.target));
  if (!isLive(claim, now, expired))
    return { ok: false, reason: `the claim is ${claim.status} or expired` };
  if ((await gh.branchHead(held.claim.branch)) === undefined)
    return { ok: false, reason: `the lock branch ${claim.branch} is gone` };
  return { ok: true, claim };
}

export async function updateClaim(
  gh: FactoryGitHub,
  held: HeldClaim,
  change: Partial<Pick<Claim, 'expires_at' | 'status'>>
): Promise<Claim> {
  const claim: Claim = { ...held.claim, ...change };
  await gh.updateComment(held.commentId, claimComment(claim));
  return claim;
}
