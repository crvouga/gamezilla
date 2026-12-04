// @io-wall-ok clock timers random

import { expect } from 'bun:test';
import { crossOriginFetch } from '@apps/product-ts/cross-origin-fetch';
import { createAppBearerTokenStore } from '@libs/app-root-shared-ts/auth-client-storage';
import { refreshAuth } from '@libs/auth-shared-ts/refresh-auth-fetch';
import { createInhouseAuthClient } from '@pkgs/auth-inhouse-client-ts/create-inhouse-auth-client';
import {
  type AuthClientStorage,
  createInMemoryAuthClientStorage,
} from '@pkgs/auth-inhouse-shared-ts/bearer-token-store';
import { requestSyntheticMonitorSignIn } from '@pkgs/auth-inhouse-shared-ts/synthetic-monitor';
import { wallClock, wallTimers } from '@pkgs/clock-shared-ts/wall';
import { Then, When } from './define';
import type { LiveWorld } from './live-world';
import { requireSecret } from './live-world';

const SIGNED_IN = 'team-sign-in';
const SSO_CALLBACK_PATH = '/sso-callback';

type WebSignIn = {
  readonly storage: AuthClientStorage;
  readonly deviceId: string;
};

type Known = {
  readonly externalUserId: string;
  readonly accountId: string;
};

const KNOWN = 'team-sign-in:known';

function webAuthClient(
  w: LiveWorld,
  storage: AuthClientStorage,
  providerAnswer: string | null = null
) {
  const bearerStore = createAppBearerTokenStore(storage);
  const client = createInhouseAuthClient({
    baseURL: w.origins.api,
    clock: wallClock,
    timers: wallTimers,
    fetch: crossOriginFetch(w.http, w.origins.web),
    bearerStore,
    openAuthSession: () =>
      Promise.resolve(
        providerAnswer === null
          ? { type: 'cancel' as const }
          : { type: 'success' as const, url: providerAnswer }
      ),
    callbackUrl: `${w.origins.web}${SSO_CALLBACK_PATH}`,
  });
  return { client, bearerStore };
}

async function signedInUser(
  client: ReturnType<typeof webAuthClient>['client']
): Promise<string> {
  await client.session.refresh();
  const state = client.session.getSnapshot();
  expect(state.error, 'the API could not say who is signed in').toBeNull();
  const user = state.session?.externalUserId ?? '';
  expect(user, 'the app on the web sees nobody signed in').not.toBe('');
  return user;
}

async function appAccount(
  w: LiveWorld,
  bearerToken: string | null,
  deviceId: string
): Promise<string> {
  expect(bearerToken, 'the app on the web kept no session').not.toBeNull();
  const { accountId } = await refreshAuth({
    apiUrl: w.origins.api,
    bearerToken: bearerToken ?? '',
    deviceId,
    fetchFn: crossOriginFetch(w.http, w.origins.web),
    deviceSnapshot: {},
  });
  return accountId;
}

function isWebSignIn(value: unknown): value is WebSignIn {
  return (
    typeof value === 'object' &&
    value !== null &&
    'storage' in value &&
    typeof value.storage === 'object' &&
    value.storage !== null &&
    'deviceId' in value &&
    typeof value.deviceId === 'string'
  );
}

function isKnown(value: unknown): value is Known {
  return (
    typeof value === 'object' &&
    value !== null &&
    'externalUserId' in value &&
    typeof value.externalUserId === 'string' &&
    'accountId' in value &&
    typeof value.accountId === 'string'
  );
}

function remembered<T>(
  w: LiveWorld,
  key: string,
  isValue: (value: unknown) => value is T
): T | undefined {
  const value = w.memo.get(key);
  return isValue(value) ? value : undefined;
}

function recalled(w: LiveWorld): WebSignIn {
  const signIn = remembered(w, SIGNED_IN, isWebSignIn);
  if (signIn === undefined)
    throw new Error("the team's own account has not signed in on the web");
  return signIn;
}

When("the team's own account finishes signing in on the web", async (w) => {
  const issued = await requestSyntheticMonitorSignIn({
    http: w.http,
    apiOrigin: w.origins.api,
    apiPathPrefix: '/api',
    token: requireSecret('SYNTHETIC_MONITOR_TOKEN'),
    callbackUrl: `${w.origins.web}${SSO_CALLBACK_PATH}`,
  });
  const storage = createInMemoryAuthClientStorage();
  const { client } = webAuthClient(w, storage, issued.redirectUrl);
  w.afterwards(() => webAuthClient(w, storage).client.signOut());
  await client.signIn('google');
  w.memo.set(SIGNED_IN, {
    storage,
    deviceId: crypto.randomUUID(),
  } satisfies WebSignIn);
});

Then('the app knows who they are', async (w) => {
  const signIn = recalled(w);
  const { client, bearerStore } = webAuthClient(w, signIn.storage);
  const externalUserId = await signedInUser(client);
  const accountId = await appAccount(
    w,
    await bearerStore.read(),
    signIn.deviceId
  );
  expect(accountId, 'the app has no account for them').not.toBe('');
  w.memo.set(KNOWN, { externalUserId, accountId } satisfies Known);
});

Then('they are still signed in when they come back to the app', async (w) => {
  const signIn = recalled(w);
  const known = remembered(w, KNOWN, isKnown);
  if (known === undefined)
    throw new Error('the app was never asked who they are');
  const { client, bearerStore } = webAuthClient(w, signIn.storage);
  expect(
    await signedInUser(client),
    'a different person is signed in after coming back'
  ).toBe(known.externalUserId);
  expect(
    await appAccount(w, await bearerStore.read(), signIn.deviceId),
    'the app reconciled them to a different account after coming back'
  ).toBe(known.accountId);
});
