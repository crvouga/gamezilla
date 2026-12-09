// regression: space-hosting-limit-unenforced
import { describe, expect, test } from 'bun:test';

import { LIMIT } from '@libs/permissions-shared-ts/permission-catalog';
import { DEFAULT_PERMISSION_POLICY } from '@libs/permissions-shared-ts/permission-policy';
import {
  decideLimit,
  resolveUnlockRef,
} from '@pkgs/permissions-shared-ts/decision';
import type { Facts } from '@pkgs/permissions-shared-ts/facts';
import { resolveSubject } from '@pkgs/permissions-shared-ts/resolve';

const GUEST: Facts = { auth: 'anonymous', membership: 'none' };
const FREE: Facts = { auth: 'verified', membership: 'none' };
const PLUS: Facts = { auth: 'verified', membership: 'active' };

function hosting(facts: Facts, held: number) {
  return decideLimit(
    DEFAULT_PERMISSION_POLICY,
    resolveSubject(DEFAULT_PERMISSION_POLICY, facts),
    LIMIT.hostedSpaces,
    held
  );
}

describe('hosting limit', () => {
  test('a guest hosting one space is invited to Plus for another', () => {
    const decision = hosting(GUEST, 1);
    expect(decision.allowed).toBe(false);
    expect(decision.reason).toBe('limit_reached');
    expect(
      resolveUnlockRef(DEFAULT_PERMISSION_POLICY, decision.unlockRef ?? '')
        ?.ctaTarget
    ).toBe('billing');
  });

  test('a free account hosting one space is invited to Plus for another', () => {
    const decision = hosting(FREE, 1);
    expect(decision.allowed).toBe(false);
    expect(decision.reason).toBe('limit_reached');
    expect(
      resolveUnlockRef(DEFAULT_PERMISSION_POLICY, decision.unlockRef ?? '')
        ?.ctaTarget
    ).toBe('billing');
  });

  test('a stopped space frees the place', () => {
    expect(hosting(GUEST, 0).allowed).toBe(true);
    expect(hosting(FREE, 0).allowed).toBe(true);
  });

  test('a Plus member hosts a second space', () => {
    expect(hosting(PLUS, 1).allowed).toBe(true);
  });
});
