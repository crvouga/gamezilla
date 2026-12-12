import type {
  AccessScope,
  PersonRelation,
  ProfileSection,
} from '@libs/permissions-shared-ts/access-scope';
import { grantKeyOf } from '@libs/permissions-shared-ts/capabilities';
import type { CaseInput } from '@libs/permissions-shared-ts/people';
import {
  capabilityOf,
  identityFor,
  personOf,
} from '@libs/permissions-shared-ts/people';
import type { AppGrantKey } from '@libs/permissions-shared-ts/permission-catalog';
import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import type { ServerCase } from '@libs/permissions-shared-ts/server';
import type { DecisionLayer } from '@pkgs/dmn-shared-ts/registry';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { scopedApplicationLayer } from './application';

export const PERSON_INPUT = {
  relation: 'who they are to the person',
  common: 'they have a friend in common',
  private: 'the account is private',
  audience: 'the part is shown to',
  friendRequests: 'the person takes friend requests from',
  spaceInvites: 'the person takes space invites from',
} as const;

const OTHER_PERSON = '00000000-0000-4000-8000-0000000071e2';

const COMMON_FRIEND = '00000000-0000-4000-8000-00000000c0f1';

const SEEDED_AT = '2026-09-19T08:00:00.000Z';

const RELATIONS: Readonly<Record<string, PersonRelation>> = {
  themselves: 'self',
  'a friend': 'friend',
  'someone else': 'other',
  blocked: 'blocked',
};

function textInput(input: CaseInput, name: string): string | null {
  const value = input[name];
  return typeof value === 'string' ? value : null;
}

export function personRelationOf(input: CaseInput): PersonRelation {
  const relation = RELATIONS[textInput(input, PERSON_INPUT.relation) ?? ''];
  if (relation === undefined) {
    throw new Error('conformance: the case names no relation to the person');
  }
  return relation;
}

export function personTargetOf(input: CaseInput): string {
  return personRelationOf(input) === 'self'
    ? identityFor(personOf(input)).actorId
    : OTHER_PERSON;
}

function levelOf(words: string | null): string | null {
  if (words === null) return null;
  return words.replaceAll(' ', '_');
}

export function personPrivacyOf(input: CaseInput) {
  const audience = levelOf(textInput(input, PERSON_INPUT.audience));
  return {
    accountPrivate: textInput(input, PERSON_INPUT.private) === 'yes',
    audience: audience === 'friends' || audience === 'nobody' ? audience : null,
    friendRequests: levelOf(textInput(input, PERSON_INPUT.friendRequests)),
    spaceInvites: levelOf(textInput(input, PERSON_INPUT.spaceInvites)),
  };
}

export function personCaseScope(
  input: CaseInput,
  section: ProfileSection
): AccessScope {
  const privacy = personPrivacyOf(input);
  const friendRequests = privacy.friendRequests;
  const spaceInvites = privacy.spaceInvites;
  return {
    person: {
      relation: personRelationOf(input),
      friendInCommon: textInput(input, PERSON_INPUT.common) === 'yes',
      accountPrivate: privacy.accountPrivate,
      ...(friendRequests === 'friends_of_friends' || friendRequests === 'nobody'
        ? { friendRequestsFrom: friendRequests }
        : {}),
      ...(spaceInvites === 'friends' || spaceInvites === 'nobody'
        ? { spaceInvitesFrom: spaceInvites }
        : {}),
      sections:
        privacy.audience === null ? {} : { [section]: privacy.audience },
    },
  };
}

async function befriend(c: ServerCase, a: string, b: string): Promise<void> {
  const [low, high] = a < b ? [a, b] : [b, a];
  await c.db.run(sql`
    INSERT INTO friends_friendships (
      id, user_low, user_high, source_request_id, created_at, updated_at, deleted_at
    ) VALUES (
      ${`friendship:${low}:${high}`}, ${low}, ${high}, ${null},
      ${SEEDED_AT}, ${SEEDED_AT}, ${null}
    )
    ON CONFLICT (id) DO NOTHING
  `);
}

async function seedRelation(c: ServerCase, target: string): Promise<void> {
  const relation = personRelationOf(c.input);
  if (relation === 'friend') await befriend(c, c.env.actorId, target);
  if (relation === 'blocked') {
    await c.db.run(sql`
      INSERT INTO friends_blocks (
        id, blocker_id, blocked_id, created_at, updated_at, deleted_at
      ) VALUES (
        ${'block'}, ${target}, ${c.env.actorId}, ${SEEDED_AT}, ${SEEDED_AT}, ${null}
      )
    `);
  }
  if (textInput(c.input, PERSON_INPUT.common) === 'yes') {
    await befriend(c, c.env.actorId, COMMON_FRIEND);
    await befriend(c, target, COMMON_FRIEND);
  }
}

export async function seedPerson(
  c: ServerCase,
  section: ProfileSection
): Promise<void> {
  const target = personTargetOf(c.input);
  const privacy = personPrivacyOf(c.input);
  const shownTo = (part: ProfileSection): string =>
    part === section ? (privacy.audience ?? 'everyone') : 'everyone';
  await seedRelation(c, target);
  await c.db.run(sql`
    INSERT INTO profile_privacy_settings (
      id, owner_id, account_private, profile_visibility, activity_visibility,
      friends_visibility, matches_visibility, stats_visibility,
      presence_visibility, friend_requests_policy, space_invites_policy,
      created_at, updated_at, deleted_at
    ) VALUES (
      ${`privacy:${target}`}, ${target}, ${privacy.accountPrivate},
      ${shownTo('profile')},
      ${shownTo('activity')},
      ${shownTo('friends')},
      ${shownTo('matches')},
      ${shownTo('stats')},
      ${shownTo('presence')},
      ${privacy.friendRequests ?? 'everyone'}, ${privacy.spaceInvites ?? 'everyone'},
      ${SEEDED_AT}, ${SEEDED_AT}, ${null}
    )
  `);
}

const SECTION_OF: ReadonlyMap<AppGrantKey, ProfileSection> = new Map([
  [PERMISSION.profileView, 'profile'],
  [PERMISSION.profileViewActivity, 'activity'],
  [PERMISSION.profileViewFriends, 'friends'],
  [PERMISSION.profileViewMatches, 'matches'],
  [PERMISSION.profileViewStats, 'stats'],
  [PERMISSION.profileViewPresence, 'presence'],
]);

export function profileSectionOf(input: CaseInput): ProfileSection {
  return SECTION_OF.get(grantKeyOf(capabilityOf(input))) ?? 'profile';
}

export function personApplicationLayer(
  sectionOf: (input: CaseInput) => ProfileSection
): DecisionLayer {
  return scopedApplicationLayer((input) =>
    personCaseScope(input, sectionOf(input))
  );
}
