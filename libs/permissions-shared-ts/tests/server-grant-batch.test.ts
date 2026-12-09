import { expect, test } from 'bun:test';
import { ClientConfigKey } from '@libs/app-config-shared-ts/client-config-keys';
import {
  decideForActor,
  decideGrantsForActor,
} from '@libs/permissions-shared-ts/decide-for-actor';
import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import { DEFAULT_PERMISSION_POLICY } from '@libs/permissions-shared-ts/permission-policy';
import type { AccessReader } from '@libs/permissions-shared-ts/read-access';
import { assertProperty } from '@pkgs/property-shared-ts/assert-property';
import {
  attachRequestReadScope,
  bumpRequestReadVersion,
} from '@pkgs/sql-client-root-shared-ts/statement-cache';
import type { Sql } from '@pkgs/sql-root-shared-ts/sql';
import fc from 'fast-check';

const NOW = Date.parse('2026-11-15T17:22:55.848Z');
const IDENTITY = { actorId: 'device', accountId: 'account', isAnon: false };
const ROOM_KEYS = [
  PERMISSION.spacesJoin,
  PERMISSION.spacesSelectGame,
  PERMISSION.spacesLeave,
  PERMISSION.spacesStop,
  PERMISSION.spacesEnd,
  PERMISSION.spacesRename,
  PERMISSION.gameSessionCreate,
  PERMISSION.gameSessionConfigure,
  PERMISSION.gameSessionInvite,
  PERMISSION.gameSessionBot,
  PERMISSION.gameSessionStart,
  PERMISSION.gameSessionCancel,
  PERMISSION.gameSessionJoin,
  PERMISSION.gameSessionWatch,
  PERMISSION.gameSessionPlay,
] as const;

function reader() {
  const calls: string[] = [];
  let policy = DEFAULT_PERMISSION_POLICY;
  const db: AccessReader = {
    async query<T extends Record<string, unknown>>(
      query: Sql<T>
    ): Promise<Record<string, unknown>[]> {
      calls.push(query.sql);
      return query.sql.includes('client_config')
        ? [
            {
              id: ClientConfigKey.permissionPolicy,
              value: JSON.stringify(policy),
              deleted_at: null,
            },
          ]
        : [];
    },
  };
  return {
    db,
    calls,
    replacePolicy: (next: typeof policy) => {
      policy = next;
    },
  };
}

// regression: room-grants-repeat-access-reads
test('fourteen room grants read the actor access snapshot once', async () => {
  const { db, calls } = reader();
  const grants = await decideGrantsForActor(db, {
    identity: IDENTITY,
    keys: ROOM_KEYS,
    nowMs: NOW,
    clientAtMs: NOW,
    scope: { spacePresence: 'host' },
  });
  expect(grants).toContain(PERMISSION.spacesSelectGame);
  expect(calls.filter((query) => query.includes('client_config'))).toHaveLength(
    1
  );
  expect(
    calls.filter((query) => query.includes('billing_subscriptions'))
  ).toHaveLength(1);
});

test('a later grant batch reads policy changes instead of retaining the first snapshot', async () => {
  const { db, replacePolicy, calls } = reader();
  const args = {
    identity: IDENTITY,
    keys: [PERMISSION.spacesSelectGame],
    nowMs: NOW,
    clientAtMs: NOW,
    scope: { spacePresence: 'host' as const },
  };
  expect(await decideGrantsForActor(db, args)).toEqual(args.keys);
  replacePolicy({
    ...DEFAULT_PERMISSION_POLICY,
    restrictions: {
      ...DEFAULT_PERMISSION_POLICY.restrictions,
      revoked: { when: 'always', deny: args.keys, reason: 'restricted' },
    },
  });
  expect(await decideGrantsForActor(db, args)).toEqual([]);
  expect(calls).toHaveLength(4);
});

test('batch grants equal individual decisions across identities, scopes and key sets', async () => {
  await assertProperty(
    'room grant batching preserves decisions',
    fc.asyncProperty(
      fc.boolean(),
      fc.constantFrom('host' as const, 'guest' as const, null),
      fc.subarray([...ROOM_KEYS]),
      async (anonymous, presence, keys) => {
        const { db } = reader();
        const args = {
          identity: {
            ...IDENTITY,
            accountId: anonymous ? null : 'account',
            isAnon: anonymous,
          },
          nowMs: NOW,
          clientAtMs: NOW,
          scope: { spacePresence: presence },
        };
        const individual = await Promise.all(
          keys.map(async (key) => ({
            key,
            allowed: (await decideForActor(db, { ...args, key })).allowed,
          }))
        );
        expect(await decideGrantsForActor(db, { ...args, keys })).toEqual(
          individual
            .filter((decision) => decision.allowed)
            .map((decision) => decision.key)
        );
      }
    )
  );
});

test('scoped request cache deduplicates repeated access reads and clears on version bump', async () => {
  const { db, replacePolicy, calls } = reader();
  const scoped = attachRequestReadScope({ query: db.query });
  for (let i = 0; i < 10; i++) {
    const decision = await decideForActor(scoped, {
      identity: IDENTITY,
      key: PERMISSION.spacesSelectGame,
      scope: { spacePresence: 'host' },
      nowMs: NOW,
      clientAtMs: NOW,
    });
    expect(decision.allowed).toBe(true);
  }
  expect(calls.filter((q) => q.includes('client_config'))).toHaveLength(1);
  expect(calls.filter((q) => q.includes('billing_subscriptions'))).toHaveLength(
    1
  );

  replacePolicy({
    ...DEFAULT_PERMISSION_POLICY,
    restrictions: {
      ...DEFAULT_PERMISSION_POLICY.restrictions,
      revoked: {
        when: 'always',
        deny: [PERMISSION.spacesSelectGame],
        reason: 'restricted',
      },
    },
  });
  bumpRequestReadVersion(scoped, 'access');
  const after = await decideForActor(scoped, {
    identity: IDENTITY,
    key: PERMISSION.spacesSelectGame,
    scope: { spacePresence: 'host' },
    nowMs: NOW,
    clientAtMs: NOW,
  });
  expect(after.allowed).toBe(false);
  expect(calls.filter((q) => q.includes('client_config'))).toHaveLength(2);
  expect(calls.filter((q) => q.includes('billing_subscriptions'))).toHaveLength(
    2
  );
});
