import { afterEach, expect, test } from 'bun:test';
import {
  SESSION_TOKEN_KEY,
  SIGN_IN_PENDING_KEY,
} from '@libs/auth-shared-ts/auth-storage-keys';
import { cleanup } from '@solidjs/testing-library';
import { flush } from 'solid-js';
import { signInLifecycleFixture } from './sign-in-lifecycle-fixture';

afterEach(cleanup);

// regression: sign-in-callback-hydration-cancelled-before-exchange
test('a hydrated guest during callback exchange stays loading until its account is ready', async () => {
  const fixture = await signInLifecycleFixture();
  fixture.publish({ isHydrated: true, session: null, error: null });
  flush();
  expect(fixture.lifecycle.phase()).toBe('loading');
  expect(fixture.store.getValue(SIGN_IN_PENDING_KEY)).not.toBeNull();
  fixture.publish({
    isHydrated: true,
    session: {
      externalUserId: 'alice-google',
      accountId: null,
      email: 'alice.559006d7@gmail.com',
      expiresAt: null,
      authenticatedAt: null,
    },
    error: null,
  });
  flush();
  expect(fixture.lifecycle.phase()).toBe('loading');
  await fixture.store.write(SESSION_TOKEN_KEY, 'ready-alice-session');
  expect(fixture.lifecycle.phase()).toBe('success');
});

test('a resumed callback failure still explains the failure and clears pending', async () => {
  const fixture = await signInLifecycleFixture();
  const error = new Error('Provider declined sign-in');
  fixture.publish({ isHydrated: true, session: null, error });
  flush();
  expect(fixture.lifecycle.phase()).toBe('error');
  expect(fixture.lifecycle.error()).toBe(error);
  expect(fixture.store.getValue(SIGN_IN_PENDING_KEY)).toBeNull();
});

test('an abandoned callback still reaches its existing bounded recovery state', async () => {
  const fixture = await signInLifecycleFixture();
  fixture.publish({ isHydrated: true, session: null, error: null });
  flush();
  fixture.time.clock.advance(12_000);
  expect(fixture.lifecycle.phase()).toBe('error');
  expect(fixture.lifecycle.error()?.message).toBe(
    'Sign-in timed out. Please try again.'
  );
  expect(fixture.store.getValue(SIGN_IN_PENDING_KEY)).toBeNull();
});

// regression: sign-in-success-then-timed-out
test('a sign-in that succeeded after a slow return is never timed out', async () => {
  const fixture = await signInLifecycleFixture({ returnedAfterMs: 40_000 });
  fixture.publish({ isHydrated: true, session: null, error: null });
  flush();
  expect(fixture.lifecycle.phase()).toBe('loading');
  fixture.time.clock.advance(2_000);
  await fixture.store.write(SESSION_TOKEN_KEY, 'ready-alice-session');
  expect(fixture.lifecycle.phase()).toBe('success');
  fixture.time.clock.advance(60_000);
  expect(fixture.lifecycle.phase()).toBe('success');
  expect(fixture.lifecycle.error()).toBeNull();
  // The marker holds the dialog open until the person dismisses it.
  expect(fixture.store.getValue(SIGN_IN_PENDING_KEY)).not.toBeNull();
  fixture.lifecycle.dismiss();
  flush();
  expect(fixture.lifecycle.phase()).toBe('idle');
  expect(fixture.store.getValue(SIGN_IN_PENDING_KEY)).toBeNull();
});
