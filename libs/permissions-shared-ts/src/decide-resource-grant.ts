import type { Decision } from '@pkgs/permissions-shared-ts/decision';
import { policyAt } from '@pkgs/permissions-shared-ts/policy';
import type { AccessScope } from './access-scope';
import { decideGrant } from './decide-for-actor';
import type { AppGrantKey } from './permission-catalog';
import { DEFAULT_PERMISSION_POLICY } from './permission-policy';

const RESOURCE_POLICY = policyAt(DEFAULT_PERMISSION_POLICY, 0);

export function decideResourceGrant(args: {
  readonly actorId: string;
  readonly key: AppGrantKey;
  readonly scope: AccessScope;
}): Decision {
  return decideGrant({
    actorId: args.actorId,
    policy: RESOURCE_POLICY,
    facts: {},
    key: args.key,
    scope: args.scope,
  });
}
