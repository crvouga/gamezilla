import { describe, expect, test } from 'bun:test';
import type { AccessScope } from '@libs/permissions-shared-ts/access-scope';
import { decideGrant } from '@libs/permissions-shared-ts/decide-for-actor';
import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import { DEFAULT_PERMISSION_POLICY } from '@libs/permissions-shared-ts/permission-policy';

const GUEST = { auth: 'anonymous', membership: 'none' } as const;

function mayJoin(scope?: AccessScope): boolean {
  return decideGrant({
    actorId: 'guest-device',
    policy: DEFAULT_PERMISSION_POLICY,
    facts: GUEST,
    key: PERMISSION.spacesJoin,
    scope,
  }).allowed;
}

const outsider = {
  spacePresence: null,
  spaceAdmission: { visibility: 'private', listed: false, friendOfHost: false },
} as const;

describe('guest space join access', () => {
  test('a guest may join spaces at all', () => {
    expect(mayJoin()).toBe(true);
  });

  test('a guest with the link may open a public space', () => {
    expect(
      mayJoin({
        ...outsider,
        spaceAdmission: { ...outsider.spaceAdmission, visibility: 'public' },
      })
    ).toBe(true);
  });

  test('a guest with an ACL row may reopen a private space', () => {
    expect(
      mayJoin({
        ...outsider,
        spaceAdmission: { ...outsider.spaceAdmission, listed: true },
      })
    ).toBe(true);
  });

  test('a guest host may reopen their own private space', () => {
    expect(mayJoin({ ...outsider, spacePresence: 'host' })).toBe(true);
  });

  test('a friend of the host may join a private space', () => {
    expect(
      mayJoin({
        ...outsider,
        spaceAdmission: { ...outsider.spaceAdmission, friendOfHost: true },
      })
    ).toBe(true);
  });

  test('a guest without ACL is refused a private space', () => {
    expect(mayJoin(outsider)).toBe(false);
  });
});
