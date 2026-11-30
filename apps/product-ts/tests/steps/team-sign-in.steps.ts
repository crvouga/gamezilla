// @io-wall-ok — live health: a real sign-in against the deployed API.
/**
 * `specs/auth/sign-in.feature`: the team's own account finishing a sign-in on
 * the web. Google cannot be driven headlessly, so the synthetic-monitor
 * credential stands in for Google's answer: the hidden route issues the same
 * one-time `/sso-callback?code=` a Google callback ends in. Everything after
 * it is the web app's own auth client, seeing the API cross-origin as a page
 * on the web origin does: it trades the code for a session, keeps the session
 * token where the web app keeps it, asks who is signed in, and reconciles the
 * account the way the app does on load (`/identity/refresh`).
 */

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

/** What the web app on this device keeps across a reload. */
type WebSignIn = {
  /** The web app's storage: only the session token survives a reload. */
  readonly storage: AuthClientStorage;
  readonly deviceId: string;
};

/** Who the app said was signed in, the first time it was asked. */
type Known = {
  readonly externalUserId: string;
  readonly accountId: string;
};

const KNOWN = 'team-sign-in:known';

/** The web app's auth client on a page of the web origin, over `storage`. */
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
    // Where Google would send the person back, the monitor's code is.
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

/** Who the web app's client says is signed in, after asking the API. */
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

/** The account the app reconciles this device to on load, as the app does. */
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

function recalled(w: LiveWorld): WebSignIn {
  const signIn = w.memo.get(SIGNED_IN) as WebSignIn | undefined;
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
  const known = w.memo.get(KNOWN) as Known | undefined;
  if (known === undefined)
    throw new Error('the app was never asked who they are');
  // A reload keeps only what the web app stored, so start a new client on it.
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
