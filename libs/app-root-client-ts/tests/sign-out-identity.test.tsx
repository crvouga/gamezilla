import { afterEach, expect, test } from 'bun:test';
import {
  LAST_LOCAL_ACCOUNT_ID_KEY,
  SESSION_TOKEN_KEY,
} from '@libs/auth-shared-ts/auth-storage-keys';
import { cleanup } from '@solidjs/testing-library';
import { GUEST_ID, signOutFixture } from './sign-out-fixture';

afterEach(cleanup);

// regression: sign-out-keeps-account-identity
test.each([
  [true, true, true],
  [true, false, true],
  [true, true, false],
  [false, false, false],
])(
  'sign-out leaves the account with online=%p hydrated=%p providerSession=%p',
  async (online, hydrated, providerSession) => {
    const fixture = await signOutFixture({ online, hydrated, providerSession });
    for (let turn = 0; turn < 100; turn++) await Promise.resolve();
    await fixture.signOut();
    for (let turn = 0; turn < 100; turn++) await Promise.resolve();
    expect(fixture.store.getValue(SESSION_TOKEN_KEY)).toBeNull();
    expect(fixture.store.getValue(LAST_LOCAL_ACCOUNT_ID_KEY)).toBe(GUEST_ID);
    expect(await fixture.bearer.read()).toBeNull();
    expect(fixture.port.session.getSnapshot().session).toBeNull();
  }
);

// regression: sign-out-keeps-account-identity
test('the account is left before remote revocation finishes', async () => {
  const response = Promise.withResolvers<Response>();
  const requested = Promise.withResolvers<void>();
  const fixture = await signOutFixture({
    online: true,
    hydrated: true,
    providerSession: true,
    revoke: () => {
      requested.resolve();
      return response.promise;
    },
  });
  for (let turn = 0; turn < 100; turn++) await Promise.resolve();
  const done = fixture.signOut();
  await requested.promise;
  expect(fixture.store.getValue(SESSION_TOKEN_KEY)).toBeNull();
  expect(fixture.store.getValue(LAST_LOCAL_ACCOUNT_ID_KEY)).toBe(GUEST_ID);
  expect(await fixture.bearer.read()).toBeNull();
  response.resolve(Response.json({}));
  await done;
});

// regression: sign-out-keeps-account-identity
test('a refresh already in flight cannot restore the account after sign-out', async () => {
  const response = Promise.withResolvers<Response>();
  const requested = Promise.withResolvers<void>();
  const fixture = await signOutFixture({
    online: true,
    hydrated: true,
    providerSession: true,
    refresh: () => {
      requested.resolve();
      return response.promise;
    },
  });
  await requested.promise;
  await fixture.signOut();
  response.resolve(
    Response.json({ accountId: '11111111-1111-4111-8111-111111111111' })
  );
  for (let turn = 0; turn < 100; turn++) await Promise.resolve();
  expect(fixture.store.getValue(SESSION_TOKEN_KEY)).toBeNull();
  expect(fixture.store.getValue(LAST_LOCAL_ACCOUNT_ID_KEY)).toBe(GUEST_ID);
});
