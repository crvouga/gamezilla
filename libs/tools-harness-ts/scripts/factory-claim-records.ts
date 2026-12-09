import {
  type Guard,
  isSafeInteger,
  isString,
  literal,
  objectOf,
  optional,
} from './checked-shape';
import type { FactoryComment } from './factory-github';

export type ClaimKind = 'issue' | 'repair' | 'goal';

export type ClaimStatus = 'active' | 'released' | 'submitted';

export type Claim = {
  readonly worker: string;
  readonly kind: ClaimKind;
  readonly target: number;
  readonly claim: string;
  readonly branch: string;
  readonly expires_at: string;
  readonly status: ClaimStatus;
  readonly platform?: string;
  readonly cli?: string;
  readonly model?: string;
  readonly vendor?: string;
};

export type ClaimRecord = {
  readonly commentId: number;
  readonly createdAt: string;
  readonly claim: Claim;
};

const oneOf =
  <const V extends string>(values: readonly V[]): Guard<V> =>
  (value): value is V =>
    values.some((entry) => literal(entry)(value));

const isClaim: Guard<Claim> = objectOf({
  worker: isString,
  kind: oneOf(['issue', 'repair', 'goal']),
  target: isSafeInteger,
  claim: isString,
  branch: isString,
  expires_at: isString,
  status: oneOf(['active', 'released', 'submitted']),
  platform: optional(isString),
  cli: optional(isString),
  model: optional(isString),
  vendor: optional(isString),
});

const isExpiry = objectOf({ claim: isString, reason: optional(isString) });

const CLAIM_MARKER = /<!-- factory-claim (\{[^\n]*?\}) -->/;

const EXPIRY_MARKER = /<!-- factory-expired (\{[^\n]*?\}) -->/;

const REPOSITORY_ASSOCIATIONS = new Set(['OWNER', 'MEMBER', 'COLLABORATOR']);

const ACTIONS_BOT = 'github-actions[bot]';

function compareText(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

function markerJson<T>(
  body: string,
  marker: RegExp,
  guard: Guard<T>
): T | undefined {
  const raw = marker.exec(body)?.[1];
  if (raw === undefined) return undefined;
  try {
    const parsed: unknown = JSON.parse(raw);
    return guard(parsed) ? parsed : undefined;
  } catch {
    return undefined;
  }
}

function workerLogin(worker: string): string {
  return worker.split('@')[0] ?? '';
}

function trustedAuthor(comment: FactoryComment): boolean {
  return (
    comment.author === ACTIONS_BOT ||
    REPOSITORY_ASSOCIATIONS.has(comment.association)
  );
}

export function claimOf(comment: FactoryComment): Claim | undefined {
  const claim = markerJson(comment.body, CLAIM_MARKER, isClaim);
  if (claim === undefined) return undefined;
  const ownComment =
    comment.author === workerLogin(claim.worker) &&
    REPOSITORY_ASSOCIATIONS.has(comment.association);
  return ownComment ? claim : undefined;
}

export function expiredClaimIds(
  comments: readonly FactoryComment[]
): ReadonlySet<string> {
  const ids = new Set<string>();
  for (const comment of comments) {
    const expiry = markerJson(comment.body, EXPIRY_MARKER, isExpiry);
    if (expiry !== undefined && trustedAuthor(comment)) ids.add(expiry.claim);
  }
  return ids;
}

export function expiredClaimCount(comments: readonly FactoryComment[]): number {
  return expiredClaimIds(comments).size;
}

function claimRecords(
  comments: readonly FactoryComment[]
): readonly ClaimRecord[] {
  const records: ClaimRecord[] = [];
  for (const comment of comments) {
    const claim = claimOf(comment);
    if (claim !== undefined)
      records.push({
        commentId: comment.id,
        createdAt: comment.createdAt,
        claim,
      });
  }
  return records.sort(
    (a, b) => compareText(a.createdAt, b.createdAt) || a.commentId - b.commentId
  );
}

export function isLive(claim: Claim, now: Date, expired: ReadonlySet<string>) {
  return (
    claim.status === 'active' &&
    Date.parse(claim.expires_at) > now.getTime() &&
    !expired.has(claim.claim)
  );
}

export function activeClaim(
  comments: readonly FactoryComment[],
  now: Date,
  branch?: string
): ClaimRecord | undefined {
  const expired = expiredClaimIds(comments);
  return claimRecords(comments)
    .filter((record) => branch === undefined || record.claim.branch === branch)
    .findLast((record) => isLive(record.claim, now, expired));
}

export function lapsedClaims(
  comments: readonly FactoryComment[],
  now: Date,
  branch: string
): readonly ClaimRecord[] {
  const expired = expiredClaimIds(comments);
  return claimRecords(comments).filter(
    (record) =>
      record.claim.branch === branch &&
      record.claim.status === 'active' &&
      !expired.has(record.claim.claim) &&
      !isLive(record.claim, now, expired)
  );
}

export function claimComment(claim: Claim): string {
  const state: Readonly<Record<ClaimStatus, string>> = {
    active: `Claimed by \`${claim.worker}\` until ${claim.expires_at}.`,
    released: `Released by \`${claim.worker}\`.`,
    submitted: `Submitted by \`${claim.worker}\`.`,
  };
  return [
    `**Software factory** — ${state[claim.status]} Branch \`${claim.branch}\`.`,
    '',
    `<!-- factory-claim ${JSON.stringify(claim)} -->`,
  ].join('\n');
}

export function expiryComment(claim: Claim, reason: string): string {
  return [
    `**Software factory** — the claim by \`${claim.worker}\` lapsed at ${claim.expires_at}; ${reason}.`,
    '',
    `<!-- factory-expired ${JSON.stringify({ claim: claim.claim, reason })} -->`,
  ].join('\n');
}

export function leaseEnd(now: Date, minutes: number): string {
  return new Date(now.getTime() + minutes * 60_000).toISOString();
}
