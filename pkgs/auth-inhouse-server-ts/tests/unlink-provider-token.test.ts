import { describe, expect, test } from 'bun:test';
import { IdentityLinker } from '@pkgs/auth-inhouse-server-ts/identity-linker';
import type { ReleasedProviderToken } from '@pkgs/auth-root-shared-ts/auth-provider-module';
import sql from '@pkgs/sql-root-shared-ts/sql';
import type { SessionJson } from './email-link-fixture';
import { emailLinkFixture, googleIdentity } from './email-link-fixture';

const ALICE = 'alice@example.com';

async function aliceWithGoogle(
  fixture: Awaited<ReturnType<typeof emailLinkFixture>>
): Promise<SessionJson> {
  const account = await fixture.signIn(ALICE);
  await fixture.db.transaction((tx) =>
    new IdentityLinker(tx, fixture.deps).link(account.user.id, {
      ...googleIdentity('alice@gmail.example', true),
      refreshToken: 'google-refresh-token',
    })
  );
  return account;
}

function unlinkGoogle(
  fixture: Awaited<ReturnType<typeof emailLinkFixture>>,
  account: SessionJson
): Promise<Response> {
  return fixture.post('identities/unlink', { provider: 'google' }, 0, {
    authorization: `Bearer ${account.token}`,
  });
}

async function linkedProviders(
  fixture: Awaited<ReturnType<typeof emailLinkFixture>>,
  userId: string
): Promise<readonly string[]> {
  const rows = await fixture.db.query(sql<{ provider: string }>`
    SELECT provider FROM idp_accounts WHERE user_id = ${userId} ORDER BY provider
  `);
  return rows.map((row) => row.provider);
}

describe('removing a provider hands its token over for revocation in the same transaction', () => {
  test('the removed provider token is released while the removal commits', async () => {
    const released: ReleasedProviderToken[] = [];
    const fixture = await emailLinkFixture({
      onProviderTokenReleased: async (token) => {
        released.push(token);
      },
    });
    try {
      const account = await aliceWithGoogle(fixture);
      const res = await unlinkGoogle(fixture, account);
      expect(res.status).toBe(200);
      expect(await res.json()).toMatchObject({ removed: true });
      expect(released).toEqual([
        { provider: 'google', refreshToken: 'google-refresh-token' },
      ]);
      expect(await linkedProviders(fixture, account.user.id)).toEqual([
        'email',
      ]);
    } finally {
      await fixture.db.disconnect();
    }
  });

  test('a provider is not removed when its token could not be handed over', async () => {
    const fixture = await emailLinkFixture({
      onProviderTokenReleased: async () => {
        throw new Error('revocation queue unavailable');
      },
    });
    try {
      const account = await aliceWithGoogle(fixture);
      expect((await unlinkGoogle(fixture, account)).status).toBe(500);
      expect(await linkedProviders(fixture, account.user.id)).toEqual([
        'email',
        'google',
      ]);
    } finally {
      await fixture.db.disconnect();
    }
  });
});
