import type { LimitKey, PermissionKey, RoleId } from './catalog';
import type { Facts } from './facts';
import { matchesPredicate } from './facts';
import type { DenialReason, PolicyVersion, RoleSpec } from './policy';
import type { QuotaGrant } from './quota-window';
import { RoleCycleError } from './role-cycle-error';
import type { Subject } from './subject';
import { createSubject, withRoles } from './subject';
import { UnknownRoleError } from './unknown-role-error';

function roleSpec(policy: PolicyVersion, role: RoleId): RoleSpec {
  const spec = policy.roles[role];
  if (spec === undefined) throw new UnknownRoleError(role);
  return spec;
}

type ClosureFrame = {
  readonly role: RoleId;
  readonly grants: Iterator<RoleId>;
};

function closeFrom(
  policy: PolicyVersion,
  start: RoleId,
  out: RoleId[],
  done: Set<RoleId>
): void {
  const stack: ClosureFrame[] = [];
  const onStack = new Set<RoleId>();
  let stepBudget = 0;
  const enter = (role: RoleId): void => {
    if (onStack.has(role)) throw new RoleCycleError([...onStack, role]);
    if (done.has(role)) return;
    const spec = roleSpec(policy, role);
    const grants = spec.grants ?? [];
    stepBudget += grants.length + 2;
    onStack.add(role);
    out.push(role);
    done.add(role);
    stack.push({ role, grants: grants.values() });
  };
  enter(start);
  for (let step = 0; step < stepBudget; step++) {
    const frame = stack.at(-1);
    if (frame === undefined) return;
    const next = frame.grants.next();
    if (next.done) {
      stack.pop();
      onStack.delete(frame.role);
      continue;
    }
    enter(next.value);
  }
  throw new RangeError('role closure walk exceeded its step budget');
}

export function resolveRoleClosure(
  policy: PolicyVersion,
  roles: readonly RoleId[]
): readonly RoleId[] {
  const out: RoleId[] = [];
  const done = new Set<RoleId>();
  for (const role of roles) closeFrom(policy, role, out, done);
  return out;
}

export function permissionsOf(
  policy: PolicyVersion,
  subject: Subject
): ReadonlySet<PermissionKey> {
  const out = new Set<PermissionKey>();
  for (const role of resolveRoleClosure(policy, subject.roles)) {
    for (const permission of roleSpec(policy, role).permissions ?? []) {
      out.add(permission);
    }
  }
  return out;
}

function mergeCap(
  existing: number | null | undefined,
  next: number | null
): number | null {
  if (existing === undefined) return next;
  if (existing === null || next === null) return null;
  return Math.max(existing, next);
}

export function limitsOf(
  policy: PolicyVersion,
  subject: Subject
): ReadonlyMap<LimitKey, number | null> {
  const out = new Map<LimitKey, number | null>();
  for (const role of resolveRoleClosure(policy, subject.roles)) {
    const limits = roleSpec(policy, role).limits;
    if (limits === undefined) continue;
    for (const [key, cap] of Object.entries(limits)) {
      if (cap === undefined) continue;
      out.set(key, mergeCap(out.get(key), cap));
    }
  }
  return out;
}

function mergeGrant(
  existing: QuotaGrant | undefined,
  next: QuotaGrant
): QuotaGrant {
  if (existing === undefined) return next;
  if (existing.limit === null) return existing;
  if (next.limit === null) return next;
  return next.limit > existing.limit ? next : existing;
}

export function quotasOf(
  policy: PolicyVersion,
  subject: Subject
): ReadonlyMap<string, QuotaGrant> {
  const out = new Map<string, QuotaGrant>();
  for (const role of resolveRoleClosure(policy, subject.roles)) {
    for (const [key, grant] of Object.entries(
      roleSpec(policy, role).quotas ?? {}
    )) {
      out.set(key, mergeGrant(out.get(key), grant));
    }
  }
  return out;
}

export function paramsOf(
  policy: PolicyVersion,
  subject: Subject
): ReadonlyMap<string, number | null> {
  const out = new Map<string, number | null>();
  for (const role of resolveRoleClosure(policy, subject.roles)) {
    for (const [key, value] of Object.entries(
      roleSpec(policy, role).params ?? {}
    )) {
      out.set(key, mergeCap(out.get(key), value));
    }
  }
  return out;
}

export function restrictedOf(
  policy: PolicyVersion,
  subject: Subject
): ReadonlyMap<string, DenialReason> {
  const out = new Map<string, DenialReason>();
  if (subject.facts === undefined) return out;
  for (const restriction of Object.values(policy.restrictions ?? {})) {
    if (!matchesPredicate(restriction.when, subject.facts)) continue;
    for (const action of restriction.deny) {
      if (!out.has(action)) out.set(action, restriction.reason ?? 'restricted');
    }
  }
  return out;
}

export function resolveSubject(
  policy: PolicyVersion,
  facts: Facts,
  extraRoles: readonly RoleId[] = []
): Subject {
  const matched = Object.entries(policy.roles)
    .filter(
      ([, spec]) =>
        spec.when !== undefined && matchesPredicate(spec.when, facts)
    )
    .map(([role]) => role);
  return withRoles({ roles: createSubject(matched).roles, facts }, extraRoles);
}
