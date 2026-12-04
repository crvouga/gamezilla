import { resolveSubject } from '@pkgs/permissions-shared-ts/resolve';

import type { AccessInputs } from './access-facts';
import { resolveAccessFacts } from './access-facts';
import type { PlanRole } from './permission-catalog';
import { ROLE } from './permission-catalog';
import { DEFAULT_PERMISSION_POLICY } from './permission-policy';

const PLAN_ROLES: readonly PlanRole[] = [
  ROLE.planGuest,
  ROLE.planFree,
  ROLE.planPaid,
];

function isPlanRole(candidate: string): candidate is PlanRole {
  return PLAN_ROLES.some((role) => role === candidate);
}

export function resolvePlanRole(inputs: AccessInputs): PlanRole {
  const subject = resolveSubject(
    DEFAULT_PERMISSION_POLICY,
    resolveAccessFacts(inputs)
  );
  return subject.roles.find(isPlanRole) ?? ROLE.planGuest;
}
