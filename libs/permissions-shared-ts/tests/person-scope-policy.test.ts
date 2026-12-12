import { describe, expect, test } from 'bun:test';
import type {
  AudienceLevel,
  PersonRelation,
} from '@libs/permissions-shared-ts/access-scope';
import { decideGrant } from '@libs/permissions-shared-ts/decide-for-actor';
import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import { DEFAULT_PERMISSION_POLICY } from '@libs/permissions-shared-ts/permission-policy';

const ACCOUNT = { auth: 'verified', membership: 'none' } as const;

function seesActivity(
  audience: AudienceLevel,
  relation: PersonRelation,
  accountPrivate: boolean
): boolean {
  return decideGrant({
    actorId: 'viewer',
    policy: DEFAULT_PERMISSION_POLICY,
    facts: ACCOUNT,
    key: PERMISSION.profileViewActivity,
    scope: {
      person: { relation, accountPrivate, sections: { activity: audience } },
    },
  }).allowed;
}

describe('who sees a part of a profile', () => {
  test('everyone, friends, nobody and a private account', () => {
    expect(seesActivity('nobody', 'self', true)).toBe(true);
    expect(seesActivity('nobody', 'friend', false)).toBe(false);
    expect(seesActivity('friends', 'friend', false)).toBe(true);
    expect(seesActivity('friends', 'other', false)).toBe(false);
    expect(seesActivity('everyone', 'other', false)).toBe(true);
    expect(seesActivity('everyone', 'other', true)).toBe(false);
    expect(seesActivity('everyone', 'friend', true)).toBe(true);
    expect(seesActivity('everyone', 'blocked', false)).toBe(false);
  });

  test('without a person in scope nobody sees anything', () => {
    expect(
      decideGrant({
        actorId: 'viewer',
        policy: DEFAULT_PERMISSION_POLICY,
        facts: ACCOUNT,
        key: PERMISSION.profileView,
      }).allowed
    ).toBe(false);
  });
});
