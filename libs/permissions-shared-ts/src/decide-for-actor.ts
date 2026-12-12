import type { Decision } from '@pkgs/permissions-shared-ts/decision';
import { decide, decideLimit } from '@pkgs/permissions-shared-ts/decision';
import type { Facts } from '@pkgs/permissions-shared-ts/facts';
import type { PolicyVersion } from '@pkgs/permissions-shared-ts/policy';
import { policyAt } from '@pkgs/permissions-shared-ts/policy';
import { resolveSubject } from '@pkgs/permissions-shared-ts/resolve';

import type { AccessScope } from './access-scope';
import type { AppGrantKey, AppLimit, AppPolicyKey } from './permission-catalog';
import type { AccessIdentity, AccessReader } from './read-access';
import { readAccess } from './read-access';
import { resolveScopedSubject } from './resource-roles';

export function decideGrant(args: {
  readonly actorId: string;
  readonly policy: PolicyVersion<AppPolicyKey, AppLimit>;
  readonly facts: Facts;
  readonly key: AppGrantKey;
  readonly scope?: AccessScope | undefined;
}): Decision {
  const subject = resolveScopedSubject(args.policy, {
    facts: args.facts,
    actorId: args.actorId,
    scope: args.scope,
  });
  return decide(args.policy, subject, args.key);
}

export async function decideForActor(
  db: AccessReader,
  args: {
    readonly identity: AccessIdentity;
    readonly key: AppGrantKey;
    readonly nowMs: number;
    readonly clientAtMs: number;
    readonly scope?: AccessScope | undefined;
  }
): Promise<Decision> {
  const access = await readAccess(db, args.identity, args.nowMs);
  const policy = policyAt(access.policy, args.clientAtMs);
  return decideGrant({
    actorId: args.identity.actorId,
    policy,
    facts: access.facts,
    key: args.key,
    scope: args.scope,
  });
}

export async function decideGrantsForActor(
  db: AccessReader,
  args: {
    readonly identity: AccessIdentity;
    readonly keys: readonly AppGrantKey[];
    readonly nowMs: number;
    readonly clientAtMs: number;
    readonly scope?: AccessScope | undefined;
  }
): Promise<readonly AppGrantKey[]> {
  if (args.keys.length === 0) return [];
  const access = await readAccess(db, args.identity, args.nowMs);
  const policy = policyAt(access.policy, args.clientAtMs);
  return args.keys.filter(
    (key) =>
      decideGrant({
        actorId: args.identity.actorId,
        policy,
        facts: access.facts,
        key,
        scope: args.scope,
      }).allowed
  );
}

export async function decideLimitForActor(
  db: AccessReader,
  args: {
    readonly identity: AccessIdentity;
    readonly limit: AppLimit;
    readonly used: number;
    readonly nowMs: number;
    readonly clientAtMs: number;
  }
): Promise<Decision> {
  const access = await readAccess(db, args.identity, args.nowMs);
  const policy = policyAt(access.policy, args.clientAtMs);
  const subject = resolveSubject(policy, access.facts, []);
  return decideLimit(policy, subject, args.limit, args.used);
}

export type ScopedDecider = (
  key: AppGrantKey,
  scope?: AccessScope | undefined
) => Decision;

export async function scopedDeciderForActor(
  db: AccessReader,
  args: {
    readonly identity: AccessIdentity;
    readonly nowMs: number;
    readonly clientAtMs: number;
  }
): Promise<ScopedDecider> {
  const access = await readAccess(db, args.identity, args.nowMs);
  const policy = policyAt(access.policy, args.clientAtMs);
  return (key, scope) =>
    decideGrant({
      actorId: args.identity.actorId,
      policy,
      facts: access.facts,
      key,
      scope,
    });
}
