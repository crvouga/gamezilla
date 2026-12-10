import { expect, test } from 'bun:test';
import { bugReporterTrustOnServer } from '@libs/permissions-server-ts/bug-reporter-trust';
import { permissionPolicyForAdmins } from '@libs/permissions-shared-ts/permission-policy';
import type { Sql } from '@pkgs/sql-root-shared-ts/sql';

const DEVICE = '44444444-4444-4444-8444-444444444444';
const ALICE = '22222222-2222-4222-8222-222222222222';
const DEVELOPER = '33333333-3333-4333-8333-333333333333';

const db = {
  query: (query: Sql<Record<string, unknown>>) =>
    Promise.resolve(
      query.strings.join('?').includes('client_config')
        ? [
            {
              id: 'permission_policy',
              value: JSON.stringify(permissionPolicyForAdmins([DEVELOPER])),
              deleted_at: null,
            },
          ]
        : []
    ),
};

function trustOf(
  actor: Parameters<typeof bugReporterTrustOnServer>[1]['actor']
) {
  return bugReporterTrustOnServer(db, { actor, nowMs: 0 });
}

test('a sender the app does not know is a guest', async () => {
  expect(await trustOf(null)).toBe('guest');
});

test('a guest is a guest', async () => {
  expect(
    await trustOf({ deviceId: DEVICE, accountId: ALICE, isAnon: true })
  ).toBe('guest');
});

test('a signed-in person is a member', async () => {
  expect(
    await trustOf({ deviceId: DEVICE, accountId: ALICE, isAnon: false })
  ).toBe('member');
});

test('an admin of the deployment is a developer', async () => {
  expect(
    await trustOf({ deviceId: DEVICE, accountId: DEVELOPER, isAnon: false })
  ).toBe('developer');
});
