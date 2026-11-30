import type { RoleId } from './catalog';
import type { Facts } from './facts';

export type Subject = {
  readonly roles: readonly RoleId[];
  readonly facts?: Facts;
};

function appendRoles(
  roles: readonly RoleId[],
  extra: readonly RoleId[]
): RoleId[] {
  const out: RoleId[] = [];
  const seen = new Set<RoleId>();
  for (const role of [...roles, ...extra]) {
    if (seen.has(role)) continue;
    seen.add(role);
    out.push(role);
  }
  return out;
}

export function createSubject(roles: readonly RoleId[]): Subject {
  return { roles: appendRoles([], roles) };
}

export function withRoles(subject: Subject, roles: readonly RoleId[]): Subject {
  return {
    roles: appendRoles(subject.roles, roles),
    ...(subject.facts === undefined ? {} : { facts: subject.facts }),
  };
}
