import { describe, expect, test } from 'bun:test';
import { createAuthServerAdapter } from '@pkgs/auth-inhouse-server-ts/create-auth-server-adapter';
import { IdentityLinker } from '@pkgs/auth-inhouse-server-ts/identity-linker';
import type { ProviderIdentity } from '@pkgs/auth-inhouse-server-ts/provider-identity';
import sql from '@pkgs/sql-root-shared-ts/sql';
import type { SessionJson } from './email-link-fixture';
import {
  emailLinkFixture,
  googleIdentity,
  sessionOf,
} from './email-link-fixture';
import { stringFieldOf } from './json-body';

const ALICE = 'alice@example.com';
const BOB = 'bob@example.com';
const EMAIL_VERIFIED_FLAGS: readonly unknown[] = [1, true];

type Fixture = Awaited<ReturnType<typeof emailLinkFixture>>;

function googleSignIn(fixture: Fixture, identity: ProviderIdentity) {
  return fixture.db.transaction((tx) =>
    new IdentityLinker(tx, fixture.deps).signIn(identity, null)
  );
}

function bearer(session: SessionJson): Record<string, string> {
  return { authorization: `Bearer ${session.token}` };
}

async function firstLinkCreatesAccount(): Promise<void> {
  const fixture = await emailLinkFixture();
  try {
    const first = await fixture.signIn(' Alice@Example.COM ');
    const later = await fixture.signIn(ALICE);
    expect(later.user.id).toBe(first.user.id);
    expect(later.token).not.toBe(first.token);
    const identities = await fixture.db.query(
      sql<{
        user_id: string;
        provider: string;
        provider_user_id: string;
        email: string;
        email_verified: unknown;
      }>`SELECT user_id, provider, provider_user_id, email, email_verified FROM idp_accounts`
    );
    expect(identities).toHaveLength(1);
    expect(identities[0]).toMatchObject({
      user_id: first.user.id,
      provider: 'email',
      provider_user_id: ALICE,
      email: ALICE,
    });
    expect(EMAIL_VERIFIED_FLAGS).toContain(identities[0]?.email_verified);
    expect((await fixture.signIn(BOB)).user.id).not.toBe(first.user.id);
  } finally {
    await fixture.db.disconnect();
  }
}

async function linkJoinsProviderVerifiedAccount(): Promise<void> {
  const fixture = await emailLinkFixture();
  try {
    const google = await googleSignIn(fixture, googleIdentity(ALICE, true));
    if (google.kind !== 'signed_in') throw new Error('Expected an account');
    const session = await fixture.signIn(ALICE);
    expect(session.user.id).toBe(google.userId);
    const listed = await fixture.deps.getSql().query(
      sql<{
        provider: string;
      }>`SELECT provider FROM idp_accounts ORDER BY provider`
    );
    expect(listed.map((row) => row.provider)).toEqual(['email', 'google']);
  } finally {
    await fixture.db.disconnect();
  }
}

async function emailedLinkProvesParkedIdentity(): Promise<void> {
  const fixture = await emailLinkFixture();
  try {
    const account = await fixture.signIn(ALICE);
    const unverified = googleIdentity(ALICE, false);
    const parked = await googleSignIn(fixture, unverified);
    if (parked.kind !== 'link_required')
      throw new Error('Expected proof to be asked for');
    expect(parked.providers).toEqual(['email']);
    const token = await fixture.mailedToken(ALICE, {
      pendingLink: parked.token,
    });
    const proven = await fixture.post('email/confirm', { token });
    expect(proven.status).toBe(200);
    expect((await sessionOf(proven)).user.id).toBe(account.user.id);
    expect(await googleSignIn(fixture, unverified)).toMatchObject({
      kind: 'signed_in',
      userId: account.user.id,
    });
    const again = await fixture.post('email/request', {
      email: ALICE,
      pendingLink: parked.token,
    });
    expect(again.status).toBe(409);
    expect(await again.json()).toEqual({ error: 'expired' });
  } finally {
    await fixture.db.disconnect();
  }
}

async function otherAccountCannotSpendProof(): Promise<void> {
  const fixture = await emailLinkFixture();
  try {
    const alice = await fixture.signIn(ALICE);
    await fixture.signIn(BOB);
    const unverified = googleIdentity(ALICE, false);
    const parked = await googleSignIn(fixture, unverified);
    if (parked.kind !== 'link_required')
      throw new Error('Expected proof to be asked for');
    const token = await fixture.mailedToken(BOB, {
      pendingLink: parked.token,
    });
    const refused = await fixture.post('email/confirm', { token });
    expect(refused.status).toBe(409);
    expect(await refused.json()).toEqual({ error: 'link_mismatch' });
    expect(refused.headers.get('set-auth-token')).toBeNull();
    const holders = await fixture.db.query(
      sql<{
        user_id: string;
      }>`SELECT user_id FROM idp_accounts WHERE provider = ${'google'}`
    );
    expect(holders).toEqual([]);
    expect((await fixture.signIn(ALICE)).user.id).toBe(alice.user.id);
  } finally {
    await fixture.db.disconnect();
  }
}

async function unverifiedLinkWaitsForProof(): Promise<void> {
  const fixture = await emailLinkFixture();
  try {
    const google = await googleSignIn(fixture, googleIdentity(ALICE, false));
    if (google.kind !== 'signed_in') throw new Error('Expected an account');
    const token = await fixture.mailedToken(ALICE);
    const waiting = await fixture.post('email/confirm', { token });
    expect(waiting.status).toBe(409);
    expect(waiting.headers.get('set-auth-token')).toBeNull();
    const askedBody: unknown = await waiting.json();
    expect(askedBody).toMatchObject({
      link_provider: 'email',
      link_providers: 'google',
      link_email: 'a•••e@example.com',
    });
    const separate = await fixture.post('link/separate', {
      token: stringFieldOf(askedBody, 'link_required'),
    });
    expect(separate.status).toBe(200);
    const own = await sessionOf(separate);
    expect(own.user.id).not.toBe(google.userId);
    expect((await fixture.signIn(ALICE)).user.id).toBe(own.user.id);
  } finally {
    await fixture.db.disconnect();
  }
}

async function lastMethodKeptAndRemovedAddressUnreachable(): Promise<void> {
  const fixture = await emailLinkFixture();
  try {
    const account = await fixture.signIn(ALICE);
    const unlink = () =>
      fixture.post(
        'identities/unlink',
        { provider: 'email' },
        0,
        bearer(account)
      );
    const last = await unlink();
    expect(last.status).toBe(409);
    expect(await last.json()).toEqual({ error: 'last_identity' });
    await fixture.db.transaction((tx) =>
      new IdentityLinker(tx, fixture.deps).link(
        account.user.id,
        googleIdentity('alice@gmail.example', true)
      )
    );
    const sent = await fixture.mailedToken(ALICE);
    const removed = await unlink();
    expect(removed.status).toBe(200);
    expect(await removed.json()).toMatchObject({
      removed: true,
      identities: [{ provider: 'google' }],
    });
    const res = await fixture.post('email/confirm', { token: sent });
    expect(res.status).toBe(200);
    expect((await sessionOf(res)).user.id).not.toBe(account.user.id);
  } finally {
    await fixture.db.disconnect();
  }
}

async function deletingAccountDropsMailedLinks(): Promise<void> {
  const fixture = await emailLinkFixture();
  try {
    const account = await fixture.signIn(ALICE);
    const sent = await fixture.mailedToken(ALICE);
    const kept = await fixture.mailedToken(BOB);
    await createAuthServerAdapter(fixture.deps).deleteUser(
      account.user.id,
      fixture.db
    );
    expect((await fixture.post('email/confirm', { token: sent })).status).toBe(
      401
    );
    expect((await fixture.post('email/confirm', { token: kept })).status).toBe(
      200
    );
    expect(
      await fixture.db.query(
        sql<{
          id: string;
        }>`SELECT id FROM idp_email_links WHERE email = ${ALICE}`
      )
    ).toEqual([]);
  } finally {
    await fixture.db.disconnect();
  }
}

describe('email link identity', () => {
  test(
    'the first link creates the account and later links return to it',
    firstLinkCreatesAccount
  );
  test(
    'a link joins the account whose provider-verified address it matches',
    linkJoinsProviderVerifiedAccount
  );
  test(
    'an emailed link proves the account a parked identity matched',
    emailedLinkProvesParkedIdentity
  );
  test(
    "another account's link cannot spend the proof to take the parked identity",
    otherAccountCannotSpendProof
  );
  test(
    'a link whose address a provider never verified waits for proof instead of joining',
    unverifiedLinkWaitsForProof
  );
  test(
    'the last sign-in method cannot be removed; a removed address no longer reaches the account',
    lastMethodKeptAndRemovedAddressUnreachable
  );
  test(
    'deleting an account drops the links still in its mail',
    deletingAccountDropsMailedLinks
  );
});
