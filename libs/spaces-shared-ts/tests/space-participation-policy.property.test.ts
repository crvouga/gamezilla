import { describe, expect, test } from 'bun:test';
import type { AccessScope } from '@libs/permissions-shared-ts/access-scope';
import { decideGrant } from '@libs/permissions-shared-ts/decide-for-actor';
import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import { DEFAULT_PERMISSION_POLICY } from '@libs/permissions-shared-ts/permission-policy';
import {
  isHostMember,
  isSpaceHostActor,
  resolveMemberId,
  resolvePresenceRole,
  resolveRoomActorId,
} from '@libs/spaces-shared-ts/space-participation-policy';
import { assertProperty } from '@pkgs/property-shared-ts/assert-property';
import fc from 'fast-check';

const arbId = fc.constantFrom('', 'a', 'b', 'c');
const arbAccountId = fc.option(arbId, { nil: null });

type SpaceAccessInput = {
  readonly visibility: 'public' | 'private';
  readonly hostId: string;
  readonly hostAccountId: string | null;
  readonly hostMemberId: string;
  readonly viewerAccountId: string | null;
  readonly viewerDeviceId: string;
  readonly viewerMemberId: string;
  readonly hasSpaceUser: boolean;
  readonly isFriendOfHost: boolean;
};

const arbInput: fc.Arbitrary<SpaceAccessInput> = fc.record({
  visibility: fc.constantFrom('public' as const, 'private' as const),
  hostId: arbId,
  hostAccountId: arbAccountId,
  hostMemberId: arbId,
  viewerAccountId: arbAccountId,
  viewerDeviceId: arbId,
  viewerMemberId: arbId,
  hasSpaceUser: fc.boolean(),
  isFriendOfHost: fc.boolean(),
});

function sameIdentity(a: string | null, b: string | null): boolean {
  return a !== null && b !== null && a !== '' && a === b;
}

function isHostOracle(input: SpaceAccessInput): boolean {
  return (
    sameIdentity(input.hostMemberId, input.viewerMemberId) ||
    sameIdentity(input.hostId, input.viewerDeviceId) ||
    sameIdentity(input.hostAccountId, input.viewerAccountId)
  );
}

function scopeOf(input: SpaceAccessInput): AccessScope {
  return {
    spacePresence: isHostOracle(input) ? 'host' : null,
    spaceAdmission: {
      visibility: input.visibility,
      listed: input.hasSpaceUser,
      friendOfHost: input.isFriendOfHost,
    },
  };
}

function mayJoin(input: SpaceAccessInput): boolean {
  return decideGrant({
    actorId: input.viewerDeviceId,
    policy: DEFAULT_PERMISSION_POLICY,
    facts: { auth: 'verified', membership: 'none' },
    key: PERMISSION.spacesJoin,
    scope: scopeOf(input),
  }).allowed;
}

function joinOracle(input: SpaceAccessInput): boolean {
  return (
    isHostOracle(input) ||
    input.hasSpaceUser ||
    input.visibility === 'public' ||
    input.isFriendOfHost
  );
}

describe('spaces:join in a space', () => {
  test('the policy admits the host, a listed person, a friend of the host or anyone to a public space', () => {
    assertProperty(
      'spaces:join = admission table',
      fc.property(arbInput, (input) => {
        expect(mayJoin(input)).toBe(joinOracle(input));
      })
    );
  });

  test('granting an ACL row, friendship or public visibility never revokes access', () => {
    assertProperty(
      'access is monotone in grants',
      fc.property(
        arbInput,
        fc.constantFrom('acl', 'friend', 'public'),
        (input, grant) => {
          const widened: SpaceAccessInput =
            grant === 'acl'
              ? { ...input, hasSpaceUser: true }
              : grant === 'friend'
                ? { ...input, isFriendOfHost: true }
                : { ...input, visibility: 'public' };
          if (mayJoin(input)) expect(mayJoin(widened)).toBe(true);
        }
      )
    );
  });
});

describe('host identity helpers', () => {
  test('isHostMember is non-empty equality and symmetric', () => {
    assertProperty(
      'isHostMember',
      fc.property(arbId, arbId, (hostMemberId, memberId) => {
        const result = isHostMember({ hostMemberId, memberId });
        expect(result).toBe(sameIdentity(hostMemberId, memberId));
        expect(
          isHostMember({ hostMemberId: memberId, memberId: hostMemberId })
        ).toBe(result);
      })
    );
  });

  test('presence role is host exactly when isHostMember', () => {
    assertProperty(
      'presence role',
      fc.property(arbId, arbId, (hostMemberId, memberId) => {
        const args = { hostMemberId, memberId };
        expect(resolvePresenceRole(args)).toBe(
          isHostMember(args) ? 'host' : 'guest'
        );
      })
    );
  });

  test('a host member is always a host actor', () => {
    assertProperty(
      'isHostMember => isSpaceHostActor',
      fc.property(arbInput, (input) => {
        const args = {
          hostId: input.hostId,
          hostMemberId: input.hostMemberId,
          hostAccountId: input.hostAccountId,
          memberId: input.viewerMemberId,
          accountId: input.viewerAccountId,
          deviceId: input.viewerDeviceId,
        };
        expect(isSpaceHostActor(args)).toBe(isHostOracle(input));
        if (isHostMember(args)) expect(isSpaceHostActor(args)).toBe(true);
      })
    );
  });

  test('member and room actor ids are the account id', () => {
    assertProperty(
      'member id identity',
      fc.property(fc.string(), (accountId) => {
        expect(resolveMemberId(accountId)).toBe(accountId);
        expect(resolveRoomActorId(accountId)).toBe(accountId);
      })
    );
  });
});
