import type { Facts } from '@pkgs/permissions-shared-ts/facts';
import type { PolicyVersion } from '@pkgs/permissions-shared-ts/policy';
import {
  resolveSubject,
  restrictedOf,
} from '@pkgs/permissions-shared-ts/resolve';
import type { Subject } from '@pkgs/permissions-shared-ts/subject';
import type { AccessScope, PersonScope } from './access-scope';
import {
  type AppLimit,
  type AppPolicyKey,
  type AppRole,
  ROLE,
} from './permission-catalog';
import { resolveSpaceRoles } from './space-roles';

export const PROFILE_SECTIONS = [
  'profile',
  'activity',
  'friends',
  'matches',
  'stats',
  'presence',
] as const;

export type ProfileSection = (typeof PROFILE_SECTIONS)[number];

function heldBy(actorId: string, id: string | undefined): boolean {
  return actorId.length > 0 && id === actorId;
}

export function resolveResourceRoles(
  actorId: string,
  scope?: AccessScope
): readonly AppRole[] {
  const request = scope?.friendRequest;
  return [
    ...resolveSpaceRoles(scope?.spacePresence ?? null),
    ...(heldBy(actorId, scope?.puzzleOwnerId) ? [ROLE.puzzleAuthor] : []),
    ...(heldBy(actorId, scope?.puzzlePlayerId) ? [ROLE.puzzlePlayer] : []),
    ...(heldBy(actorId, scope?.activityAuthorId) ? [ROLE.activityAuthor] : []),
    ...(heldBy(actorId, request?.fromUserId) ? [ROLE.friendRequestSender] : []),
    ...(heldBy(actorId, request?.toUserId)
      ? [ROLE.friendRequestRecipient]
      : []),
    ...(actorId.length > 0 && scope?.gameSessionCreatorId === actorId
      ? [ROLE.gameSessionCreator]
      : []),
  ];
}

function personFacts(person: PersonScope): Facts {
  const sections = person.sections ?? {};
  return {
    relation: person.relation,
    friendInCommon: person.friendInCommon === true,
    accountPrivate: person.accountPrivate === true,
    friendRequestsFrom: person.friendRequestsFrom ?? 'everyone',
    spaceInvitesFrom: person.spaceInvitesFrom ?? 'everyone',
    ...Object.fromEntries(
      PROFILE_SECTIONS.map((section) => [
        `${section}Audience`,
        sections[section] ?? 'everyone',
      ])
    ),
  };
}

function admissionFacts(scope?: AccessScope): Facts {
  const admission = scope?.spaceAdmission;
  if (admission === undefined) return {};
  return {
    spaceVisibility: admission.visibility,
    spaceListed: admission.listed,
    spaceFriendOfHost: admission.friendOfHost,
    spacePresence: scope?.spacePresence ?? null,
  };
}

export function resolveScopeFacts(scope?: AccessScope): Facts {
  return {
    ...admissionFacts(scope),
    ...(scope?.person === undefined ? {} : personFacts(scope.person)),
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
