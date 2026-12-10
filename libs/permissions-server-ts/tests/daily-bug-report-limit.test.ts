import { expect, test } from 'bun:test';
import { dailyBugReportLimitOnServer } from '@libs/permissions-server-ts/daily-bug-report-limit';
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

function limitFor(
  actor: Parameters<typeof dailyBugReportLimitOnServer>[1]['actor']
) {
  return dailyBugReportLimitOnServer(db, { actor, nowMs: 0 });
}

test('a sender the app does not know sends 20 bug reports a day', async () => {
  expect(await limitFor(null)).toBe(20);
});

test('a guest sends 20 bug reports a day', async () => {
  expect(
    await limitFor({ deviceId: DEVICE, accountId: ALICE, isAnon: true })
  ).toBe(20);
});

test('a signed-in person sends 100 bug reports a day', async () => {
  expect(
    await limitFor({ deviceId: DEVICE, accountId: ALICE, isAnon: false })
  ).toBe(100);
});

test('a developer (an admin of the deployment) has no daily bug report limit', async () => {
  expect(
    await limitFor({ deviceId: DEVICE, accountId: DEVELOPER, isAnon: false })
  ).toBeNull();
});
