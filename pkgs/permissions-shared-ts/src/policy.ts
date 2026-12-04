import type { LimitKey, PermissionKey, RoleId } from './catalog';
import type { FactPredicate } from './facts';
import type { QuotaGrant } from './quota-window';

export type RoleSpec<
  P extends string = PermissionKey,
  L extends string = LimitKey,
> = {
  readonly when?: FactPredicate;
  readonly grants?: readonly RoleId[];
  readonly permissions?: readonly P[];
  readonly limits?: Readonly<Partial<Record<L, number | null>>>;
  readonly quotas?: Readonly<Record<string, QuotaGrant>>;
  readonly params?: Readonly<Record<string, number | null>>;
};

export type RestrictionSpec = {
  readonly when: FactPredicate;
  readonly deny: readonly string[];
  readonly reason?: DenialReason;
};

export const DENIAL_REASONS = [
  'not_granted',
  'quota_exhausted',
  'limit_reached',
  'requires_account',
  'requires_connection',
  'requires_recent_proof',
  'restricted',
] as const;

export type DenialReason = (typeof DENIAL_REASONS)[number];

export type UnlockEntry = {
  readonly titleKey: string;
  readonly bodyKey?: string;
  readonly ctaTarget?: string;
  readonly secondaryCta?: string;
};

export const UI_TREATMENTS = ['hide', 'lock', 'soft'] as const;

export type UiTreatment = (typeof UI_TREATMENTS)[number];

export type PolicyVersionMeta = {
  readonly version?: string;
  readonly activeFromMs?: number;
  readonly restrictions?: Readonly<Record<string, RestrictionSpec>>;
  readonly unlockRefs?: Readonly<
    Record<string, Readonly<Partial<Record<DenialReason, UnlockEntry>>>>
  >;
  readonly treatments?: Readonly<Record<string, UiTreatment>>;
  readonly denialReasons?: Readonly<Record<string, DenialReason>>;
};

export type PolicyVersion<
  P extends string = PermissionKey,
  L extends string = LimitKey,
> = PolicyVersionMeta & {
  readonly roles: Readonly<Record<RoleId, RoleSpec<P, L>>>;
};

export type PermissionPolicy<
  P extends string = PermissionKey,
  L extends string = LimitKey,
> = PolicyVersion<P, L> & {
  readonly history?: readonly PolicyVersion<P, L>[];
};

export function definePolicy<P extends string, L extends string>(
  policy: PermissionPolicy<P, L>
): PermissionPolicy<P, L> {
  return policy;
}

export function policyVersionOf(policy: PolicyVersionMeta): string {
  return policy.version ?? '0';
}

function latestActiveAt<P extends string, L extends string>(
  versions: readonly PolicyVersion<P, L>[],
  atMs: number
): PolicyVersion<P, L> | null {
  let best: PolicyVersion<P, L> | null = null;
  for (const candidate of versions) {
    const from = candidate.activeFromMs ?? 0;
    if (from > atMs) continue;
    if (best === null || from > (best.activeFromMs ?? 0)) best = candidate;
  }
  return best;
}

function earliestOf<P extends string, L extends string>(
  versions: readonly PolicyVersion<P, L>[]
): PolicyVersion<P, L> {
  return versions.reduce((oldest, candidate) =>
    (candidate.activeFromMs ?? 0) < (oldest.activeFromMs ?? 0)
      ? candidate
      : oldest
  );
}

export function policyAt<P extends string, L extends string>(
  policy: PermissionPolicy<P, L>,
  atMs: number
): PolicyVersion<P, L> {
  const versions: PolicyVersion<P, L>[] = [policy, ...(policy.history ?? [])];
  return latestActiveAt(versions, atMs) ?? earliestOf(versions);
}
