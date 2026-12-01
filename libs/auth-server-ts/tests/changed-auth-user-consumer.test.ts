import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import {
  recordChangedAuthUser,
  registerChangedAuthUserConsumer,
} from '@libs/auth-server-ts/changed-auth-user-consumer';
import type { AuthIdentity } from '@pkgs/auth-root-shared-ts/auth-identity';
import type { AuthServerPort } from '@pkgs/auth-root-shared-ts/auth-server-port';
import { OutboxConsumerRegistry } from '@pkgs/outbox-shared-ts/define-consumer';
import { drainOutbox } from '@pkgs/outbox-shared-ts/drain';
import {
  authServerListing,
  EXTERNAL_USER,
  GOOGLE,
  openChangedAuthUser,
  PHONE,
  TABLET,
} from './changed-auth-user-fixture';

function unreachableOnce(identities: readonly AuthIdentity[]): AuthServerPort {
  const listing = authServerListing(identities);
  let calls = 0;
  return {
    ...listing,
    getUser: async (externalUserId, tx) => {
      calls += 1;
      if (calls === 1) throw new Error('identity provider unreachable');
      return listing.getUser(externalUserId, tx);
    },
  };
}

describe('a change to a person’s sign-in methods is followed up from the outbox', () => {
  let h: Awaited<ReturnType<typeof openChangedAuthUser>>;

  beforeEach(async () => {
    h = await openChangedAuthUser();
  });

  afterEach(async () => {
    await h.db.disconnect();
  });

  function drain(auth: AuthServerPort) {
    const registry = new OutboxConsumerRegistry();
    registerChangedAuthUserConsumer(registry, auth);
    return drainOutbox({
      db: h.db,
      clock: h.adapters.clock,
      createId: h.adapters.createId,
      registry,
    });
  }

  // regression: apple-delete-follow-up-request-only
  test('a deleted Apple account still ends the account’s devices when the request that recorded it never followed up and the first attempt fails', async () => {
    const account = await h.bobOnTwoDevices();
    await h.db.transaction((tx) =>
      recordChangedAuthUser(tx, h.adapters, EXTERNAL_USER)
    );
    const auth = unreachableOnce([]);

    expect((await drain(auth)).processed).toBe(0);
    expect(await h.signedInDevices(account)).toEqual([PHONE, TABLET]);

    h.adapters.clock.advance(60_000);
    expect((await drain(auth)).processed).toBe(1);
    expect(await h.signedInDevices(account)).toEqual([]);
  });

  test('an account that keeps another sign-in method keeps its devices and is told about the change', async () => {
    const account = await h.bobOnTwoDevices();
    await h.db.transaction((tx) =>
      recordChangedAuthUser(tx, h.adapters, EXTERNAL_USER)
    );

    const result = await drain(authServerListing([GOOGLE]));

    expect(result.notifyUserIds).toEqual([account]);
    expect(await h.signedInDevices(account)).toEqual([PHONE, TABLET]);
  });

  test('a change recorded in a transaction that rolls back is never followed up', async () => {
    const account = await h.bobOnTwoDevices();
    await expect(
      h.db.transaction(async (tx) => {
        await recordChangedAuthUser(tx, h.adapters, EXTERNAL_USER);
        throw new Error('identity provider write failed');
      })
    ).rejects.toThrow('identity provider write failed');

    expect((await drain(authServerListing([]))).processed).toBe(0);
    expect(await h.signedInDevices(account)).toEqual([PHONE, TABLET]);
  });
});
