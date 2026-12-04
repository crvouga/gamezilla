import type {
  DenialReason,
  PolicyVersion,
  UiTreatment,
  UnlockEntry,
} from './policy';
import { policyVersionOf } from './policy';
import type { WindowBounds } from './quota-window';
import { quotaWindowBounds } from './quota-window';
import {
  limitsOf,
  permissionsOf,
  quotasOf,
  resolveRoleClosure,
  restrictedOf,
} from './resolve';
import type { Subject } from './subject';

export type Decision = {
  readonly allowed: boolean;
  readonly reason?: DenialReason;
  readonly remaining?: number;
  readonly limit?: number;
  readonly resetsAtMs?: number;
  readonly unlockRef?: string;
  readonly policyVersion: string;
};

const UNLOCK_SEPARATOR = '#';

function unlockRefFor(
  policy: PolicyVersion,
  action: string,
  reason: DenialReason
): string | undefined {
  return policy.unlockRefs?.[action]?.[reason] === undefined
    ? undefined
    : `${action}${UNLOCK_SEPARATOR}${reason}`;
}

function deny(
  policy: PolicyVersion,
  action: string,
  reason: DenialReason
): Decision {
  const unlockRef = unlockRefFor(policy, action, reason);
  return {
    allowed: false,
    reason,
    ...(unlockRef === undefined ? {} : { unlockRef }),
    policyVersion: policyVersionOf(policy),
  };
}

function notGranted(policy: PolicyVersion, action: string): Decision {
  return deny(policy, action, policy.denialReasons?.[action] ?? 'not_granted');
}

function unlockEntryOf(
  policy: PolicyVersion,
  action: string,
  reason: string
): UnlockEntry | undefined {
  const byReason: Partial<Record<string, UnlockEntry>> | undefined =
    policy.unlockRefs?.[action];
  return byReason?.[reason];
}

export function resolveUnlockRef(
  policy: PolicyVersion,
  unlockRef: string
): UnlockEntry | undefined {
  const at = unlockRef.lastIndexOf(UNLOCK_SEPARATOR);
  if (at <= 0) return undefined;
  const action = unlockRef.slice(0, at);
  const reason = unlockRef.slice(at + 1);
  return unlockEntryOf(policy, action, reason);
}

export function treatmentOf(
  policy: PolicyVersion,
  action: string,
  kind: 'grant' | 'quota'
): UiTreatment {
  return policy.treatments?.[action] ?? (kind === 'quota' ? 'soft' : 'lock');
}

export function decide(
  policy: PolicyVersion,
  subject: Subject,
  action: string
): Decision {
  const restricted = restrictedOf(policy, subject).get(action);
  if (restricted !== undefined) return deny(policy, action, restricted);
  if (!permissionsOf(policy, subject).has(action)) {
    return notGranted(policy, action);
  }
  return { allowed: true, policyVersion: policyVersionOf(policy) };
}

export type QuotaUsage = {
  readonly used: number;
  readonly nowMs: number;
  readonly timeZone?: string | null;
  readonly amount?: number;
};

export function decideQuota(
  policy: PolicyVersion,
  subject: Subject,
  quota: string,
  usage: QuotaUsage
): Decision {
  const restricted = restrictedOf(policy, subject).get(quota);
  if (restricted !== undefined) return deny(policy, quota, restricted);
  const grant = quotasOf(policy, subject).get(quota);
  if (grant === undefined) return notGranted(policy, quota);
  const version = policyVersionOf(policy);
  if (grant.limit === null) return { allowed: true, policyVersion: version };
  const bounds = quotaWindowBounds({
    grant,
    nowMs: usage.nowMs,
    timeZone: usage.timeZone ?? null,
  });
  const amount = usage.amount ?? 1;
  const allowed = usage.used + amount <= grant.limit;
  const remaining = Math.max(
    0,
    grant.limit - usage.used - (allowed ? amount : 0)
  );
  const reset =
    bounds.resetsAtMs === null ? {} : { resetsAtMs: bounds.resetsAtMs };
  if (!allowed) {
    return {
      ...deny(policy, quota, 'quota_exhausted'),
      remaining,
      limit: grant.limit,
      ...reset,
    };
  }
  return {
    allowed: true,
    remaining,
    limit: grant.limit,
    ...reset,
    policyVersion: version,
  };
}

export function decideLimit(
  policy: PolicyVersion,
  subject: Subject,
  limit: string,
  used: number
): Decision {
  const cap = limitsOf(policy, subject).get(limit);
  const version = policyVersionOf(policy);
  if (cap === undefined || cap === null) {
    return { allowed: true, policyVersion: version };
  }
  if (used + 1 > cap) {
    return {
      ...deny(policy, limit, 'limit_reached'),
      remaining: 0,
      limit: cap,
    };
  }
  return {
    allowed: true,
    remaining: cap - used - 1,
    limit: cap,
    policyVersion: version,
  };
}

export function grantedBy(
  policy: PolicyVersion,
  subject: Subject,
  action: string
): readonly string[] {
  return resolveRoleClosure(policy, subject.roles).filter(
    (role) =>
      (policy.roles[role]?.permissions ?? []).includes(action) ||
      policy.roles[role]?.quotas?.[action] !== undefined
  );
}

export function quotaWindowOf(
  policy: PolicyVersion,
  subject: Subject,
  quota: string,
  at: { readonly nowMs: number; readonly timeZone?: string | null }
): WindowBounds | undefined {
  const grant = quotasOf(policy, subject).get(quota);
  if (grant === undefined || grant.limit === null) return undefined;
  return quotaWindowBounds({
    grant,
    nowMs: at.nowMs,
    timeZone: at.timeZone ?? null,
  });
}
