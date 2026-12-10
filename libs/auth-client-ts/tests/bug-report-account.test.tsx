import { expect, test } from 'bun:test';
import {
  BUG_REPORT_ACCOUNT_CONTEXT,
  useBugReportAccount,
} from '@libs/auth-client-ts/bug-report-account';
import {
  DEVICE_ID_KEY,
  LAST_LOCAL_ACCOUNT_ID_KEY,
  SESSION_TOKEN_KEY,
} from '@libs/auth-shared-ts/auth-storage-keys';
import {
  feedbackContextProviders,
  feedbackCredentials,
} from '@pkgs/feedback-shared-ts/context';
import { SecureStorageStoreProvider } from '@pkgs/secure-storage-root-client-ts/solid';
import { createInMemorySecureStorage } from '@pkgs/secure-storage-root-shared-ts/impl-memory';
import { createSecureStorageStore } from '@pkgs/secure-storage-root-shared-ts/secure-storage-store';
import { render } from '@solidjs/testing-library';

const ALICE = '22222222-2222-4222-8222-222222222222';

const DEVICE = '44444444-4444-4444-8444-444444444444';

async function mounted<T>(
  stored: Record<string, string>,
  read: () => T
): Promise<T> {
  const store = createSecureStorageStore(createInMemorySecureStorage());
  for (const [key, value] of Object.entries(stored))
    await store.write(key, value);
  await store.hydrate(SESSION_TOKEN_KEY);
  await store.hydrate(LAST_LOCAL_ACCOUNT_ID_KEY);
  await store.hydrate(DEVICE_ID_KEY);
  function Probe() {
    useBugReportAccount();
    return null;
  }
  const view = render(() => (
    <SecureStorageStoreProvider value={store}>
      <Probe />
    </SecureStorageStoreProvider>
  ));
  const value = read();
  view.unmount();
  return value;
}

function named(stored: Record<string, string>): Promise<unknown> {
  return mounted(stored, () =>
    feedbackContextProviders()
      .find((provider) => provider.name === BUG_REPORT_ACCOUNT_CONTEXT)
      ?.collect(new AbortController().signal)
  );
}

test('a signed-in person’s bug report names their account', async () => {
  expect(
    await named({
      [LAST_LOCAL_ACCOUNT_ID_KEY]: ALICE,
      [SESSION_TOKEN_KEY]: 'bearer',
    })
  ).toEqual({ id: ALICE });
});

test('a guest’s bug report names no account, though their app has an id', async () => {
  expect(await named({ [LAST_LOCAL_ACCOUNT_ID_KEY]: ALICE })).toEqual({});
});

test('nothing of the account is left once the app is gone', async () => {
  await named({ [LAST_LOCAL_ACCOUNT_ID_KEY]: ALICE });
  expect(
    feedbackContextProviders().some(
      (provider) => provider.name === BUG_REPORT_ACCOUNT_CONTEXT
    )
  ).toBe(false);
});

test('a signed-in person’s bug report carries their sign-in, for a higher daily limit', async () => {
  expect(
    await mounted(
      { [SESSION_TOKEN_KEY]: 'bearer', [DEVICE_ID_KEY]: DEVICE },
      feedbackCredentials
    )
  ).toEqual({ Authorization: 'Bearer bearer', 'x-anon-id': DEVICE });
});

test('a guest’s bug report carries no sign-in', async () => {
  expect(
    await mounted({ [DEVICE_ID_KEY]: DEVICE }, feedbackCredentials)
  ).toEqual({});
});

test('no sign-in is carried once the app is gone', async () => {
  await mounted(
    { [SESSION_TOKEN_KEY]: 'bearer', [DEVICE_ID_KEY]: DEVICE },
    feedbackCredentials
  );
  expect(feedbackCredentials()).toEqual({});
});
