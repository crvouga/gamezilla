import { resolveSubject } from '@pkgs/permissions-shared-ts/resolve';

import type { AccessInputs } from './access-facts';
import { resolveAccessFacts } from './access-facts';
import type { PlanRole } from './permission-catalog';
import { ROLE } from './permission-catalog';
import { DEFAULT_PERMISSION_POLICY } from './permission-policy';

const PLAN_ROLES: ReadonlySet<string> = new Set<PlanRole>([
  ROLE.planGuest,
  ROLE.planFree,
  ROLE.planPaid,
]);

export function resolvePlanRole(inputs: AccessInputs): PlanRole {
  const subject = resolveSubject(
    DEFAULT_PERMISSION_POLICY,
    resolveAccessFacts(inputs)
  );
  const role = subject.roles.find((candidate) => PLAN_ROLES.has(candidate));
  return (role ?? ROLE.planGuest) as PlanRole;
}
