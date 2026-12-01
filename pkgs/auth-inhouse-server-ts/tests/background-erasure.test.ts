import { expect, test } from 'bun:test';
import { createAuthServerAdapter } from '@pkgs/auth-inhouse-server-ts/create-auth-server-adapter';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { emailLinkFixture } from './email-link-fixture';

const ALICE = 'alice@example.com';

// regression: auth-erasure-needs-request-store
test('an account is erased by a delivery that runs outside any request', async () => {
  const fixture = await emailLinkFixture();
  try {
    const account = await fixture.signIn(ALICE);
    const outsideAnyRequest = createAuthServerAdapter({
      ...fixture.deps,
      getSql: () => {
        throw new Error('request store missing');
      },
    });
    await fixture.db.transaction((tx) =>
      outsideAnyRequest.deleteUser(account.user.id, tx)
    );
    const left = await fixture.db.query(sql<{ id: string }>`
      SELECT id FROM idp_users WHERE id = ${account.user.id}
      UNION ALL SELECT id FROM idp_sessions WHERE user_id = ${account.user.id}
      UNION ALL SELECT id FROM idp_accounts WHERE user_id = ${account.user.id}
    `);
    expect(left).toEqual([]);
  } finally {
    await fixture.db.disconnect();
  }
});
