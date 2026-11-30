import type { LimitKey, PermissionKey, RoleId } from './catalog';
import type { PolicyVersion } from './policy';
import { limitsOf, permissionsOf, resolveRoleClosure } from './resolve';
import type { Subject } from './subject';

export type PermissionDecision = {
  readonly allowed: boolean;
  readonly grantedBy: readonly RoleId[];
};

export type LimitVerdict = {
  readonly allowed: boolean;
  readonly limit: number | null;
  readonly remaining: number | null;
};

export function can(
  policy: PolicyVersion,
  subject: Subject,
  permission: PermissionKey
): PermissionDecision {
  if (!permissionsOf(policy, subject).has(permission)) {
    return { allowed: false, grantedBy: [] };
  }
  const grantedBy = resolveRoleClosure(policy, subject.roles).filter((role) =>
    (policy.roles[role]?.permissions ?? []).includes(permission)
  );
  return { allowed: true, grantedBy };
}

export function checkLimit(
  policy: PolicyVersion,
  subject: Subject,
  limit: LimitKey,
  usage: number
): LimitVerdict {
  const cap = limitsOf(policy, subject).get(limit);
  if (cap === undefined || cap === null) {
    return { allowed: true, limit: null, remaining: null };
  }
  return {
    allowed: usage < cap,
    limit: cap,
    remaining: Math.max(0, cap - usage),
  };
}
