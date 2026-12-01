export type CommitRelation = 'ahead' | 'identical' | 'behind' | 'diverged';

export type PromotionDecision =
  | { readonly kind: 'promote' }
  | { readonly kind: 'skip'; readonly reason: 'identical' | 'superseded' }
  | { readonly kind: 'refuse'; readonly reason: string };

export type LiveRelease = {
  readonly versionId: string | undefined;
  readonly commit: string | undefined;
};

export const COMMIT_SHA = /^[0-9a-f]{40}$/;

const RELATIONS: readonly string[] = [
  'ahead',
  'identical',
  'behind',
  'diverged',
];

export function parseRelation(status: unknown): CommitRelation {
  if (typeof status === 'string' && RELATIONS.includes(status)) {
    return status as CommitRelation;
  }
  throw new Error(`unknown commit relation '${String(status)}'`);
}

export function decidePromotion(
  liveCommit: string | undefined,
  relation: CommitRelation | undefined
): PromotionDecision {
  if (liveCommit === undefined) return { kind: 'promote' };
  switch (relation) {
    case 'ahead':
      return { kind: 'promote' };
    case 'identical':
      return { kind: 'skip', reason: 'identical' };
    case 'behind':
      return { kind: 'skip', reason: 'superseded' };
    case 'diverged':
      return {
        kind: 'refuse',
        reason: `candidate and live commit ${liveCommit} have diverged`,
      };
    default:
      return {
        kind: 'refuse',
        reason: `could not order the candidate against live commit ${liveCommit}`,
      };
  }
}

export function commitOf(
  ...messages: readonly (string | undefined)[]
): string | undefined {
  return messages.find((message) => message && COMMIT_SHA.test(message));
}

export function promotionMessage(commit: string): string {
  return commit;
}

export function rollbackMessage(commit: string): string {
  return `rollback: ${commit} failed its smoke check`;
}
