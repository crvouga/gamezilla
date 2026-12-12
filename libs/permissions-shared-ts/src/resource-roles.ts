import type { Facts } from '@pkgs/permissions-shared-ts/facts';
import type { PolicyVersion } from '@pkgs/permissions-shared-ts/policy';
import {
  resolveSubject,
  restrictedOf,
} from '@pkgs/permissions-shared-ts/resolve';
import type { Subject } from '@pkgs/permissions-shared-ts/subject';

import type { AccessScope } from './access-scope';
import {
  type AppLimit,
  type AppPolicyKey,
  type AppRole,
  ROLE,
} from './permission-catalog';
import { resolveSpaceRoles } from './space-roles';

export function resolveResourceRoles(
  actorId: string,
  scope?: AccessScope
): readonly AppRole[] {
  return [
    ...resolveSpaceRoles(scope?.spacePresence ?? null),
    ...(actorId.length > 0 && scope?.puzzleOwnerId === actorId
      ? [ROLE.puzzleAuthor]
      : []),
    ...(actorId.length > 0 && scope?.puzzlePlayerId === actorId
      ? [ROLE.puzzlePlayer]
      : []),
    ...(actorId.length > 0 && scope?.gameSessionCreatorId === actorId
      ? [ROLE.gameSessionCreator]
      : []),
  ];
}

export function resolveScopeFacts(scope?: AccessScope): Facts {
  const admission = scope?.spaceAdmission;
  if (admission === undefined) return {};
  return {
    spaceVisibility: admission.visibility,
    spaceListed: admission.listed,
    spaceFriendOfHost: admission.friendOfHost,
    spacePresence: scope?.spacePresence ?? null,
  };
}

export function resolveScopedSubject(args: {
  readonly policy: PolicyVersion<AppPolicyKey, AppLimit>;
  readonly facts: Facts;
  readonly actorId: string;
  readonly scope?: AccessScope | undefined;
}): Subject {
  return resolveSubject(
    args.policy,
    { ...args.facts, ...resolveScopeFacts(args.scope) },
    resolveResourceRoles(args.actorId, args.scope)
  );
}

export function isRestrictedInScope(args: {
  readonly policy: PolicyVersion<AppPolicyKey, AppLimit>;
  readonly key: AppPolicyKey;
  readonly scope: AccessScope;
}): boolean {
  return restrictedOf(args.policy, {
    roles: [],
    facts: resolveScopeFacts(args.scope),
  }).has(args.key);
}
