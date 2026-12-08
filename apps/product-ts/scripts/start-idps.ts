// @io-wall-ok random

import type { Account } from '@crvouga/mockingbird-service-oauth';
import { createServer } from '@crvouga/mockingbird-service-oauth/server';
import { PRODUCT_NAME } from '@libs/product-identity-shared-ts/product-identity';
import {
  LOCAL_ADMIN_ACCOUNTS,
  type LocalAdminIdentity,
  localAdminIdentities,
} from './local-admin-accounts';
import { mockingbirdSqliteFile } from './mockingbird-sqlite';
import type { IdpStateMode } from './stack-options';

const GOOGLE_CLIENT_ID = 'localhost-stack.apps.googleusercontent.com';
const GOOGLE_CLIENT_SECRET = 'localhost-stack-google-secret';
const APPLE_CLIENT_ID = 'dev.localhost-stack.signin';
const APPLE_TEAM_ID = 'STACKTEAM1';
const APPLE_KEY_ID = 'STACKKEY01';

const GOOGLE_ACCOUNTS = ['alice', 'bob', 'chris', 'dan', 'ed', 'fred'].map(
  (handle) => `${handle}@gmail.com`
);
const APPLE_ACCOUNTS = [
  'alice@icloud.com',
  'bob@icloud.com',
  'chris@gmail.com',
  'dan@icloud.com',
];

function accountAt(email: string): Account {
  const handle = email.slice(0, email.indexOf('@'));
  const givenName = handle.charAt(0).toUpperCase() + handle.slice(1);
  return {
    id: email.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
    email,
    name: `${givenName} Tester`,
    givenName,
    familyName: 'Tester',
  };
}

export type IdpState = {
  readonly mode: IdpStateMode;
  readonly path: string | null;
};

type IdpServer = Awaited<ReturnType<typeof createServer>>;

export type StackIdps = {
  readonly google: IdpServer;
  readonly apple: IdpServer;
  readonly adminIdentities: readonly LocalAdminIdentity[];
  readonly apiEnv: Readonly<Record<string, string>>;
};

function appleState(state: IdpState): IdpState {
  if (state.path === null) return state;
  const path = state.path.endsWith('.sqlite')
    ? `${state.path.slice(0, -'.sqlite'.length)}.apple.sqlite`
    : `${state.path}.apple`;
  return { mode: state.mode, path };
}

function storageOf(state: IdpState) {
  return state.path === null
    ? {}
    : { sqlite: mockingbirdSqliteFile(state.path) };
}

export async function createAppleClientKeys(): Promise<{
  readonly privateJwk: JsonWebKey;
  readonly publicJwk: JsonWebKey;
}> {
  const pair = await crypto.subtle.generateKey(
    { name: 'ECDSA', namedCurve: 'P-256' },
    true,
    ['sign', 'verify']
  );
  const {
    key_ops: _ops,
    ext: _ext,
    ...privateJwk
  } = await crypto.subtle.exportKey('jwk', pair.privateKey);
  const { d: _d, ...publicJwk } = privateJwk;
  return { privateJwk, publicJwk };
}

type IdpLaunch = {
  readonly apiOrigin: string;
  readonly ports: { readonly google: number; readonly apple: number };
  readonly state: IdpState;
};

type AppleClientKeys = {
  readonly privateJwk: JsonWebKey;
  readonly publicJwk: JsonWebKey;
};

function loopbackOrigin(port: number): string {
  return `http://127.0.0.1:${String(port)}`;
}

function callbackUris(apiOrigin: string, provider: 'google' | 'apple') {
  return [`${apiOrigin}/api/auth/callback/${provider}`];
}

function startGoogleIdp(args: IdpLaunch): Promise<IdpServer> {
  return createServer({
    provider: 'google',
    port: args.ports.google,
    issuer: loopbackOrigin(args.ports.google),
    ...storageOf(args.state),
    accounts: [...GOOGLE_ACCOUNTS.map(accountAt), ...LOCAL_ADMIN_ACCOUNTS],
    clients: [
      {
        id: GOOGLE_CLIENT_ID,
        name: PRODUCT_NAME,
        secret: GOOGLE_CLIENT_SECRET,
        redirectUris: callbackUris(args.apiOrigin, 'google'),
      },
    ],
  });
}

function startAppleIdp(
  args: IdpLaunch,
  keys: AppleClientKeys
): Promise<IdpServer> {
  return createServer({
    provider: 'apple',
    port: args.ports.apple,
    issuer: loopbackOrigin(args.ports.apple),
    ...storageOf(appleState(args.state)),
    accounts: [...APPLE_ACCOUNTS.map(accountAt), ...LOCAL_ADMIN_ACCOUNTS],
    behavior: { session: { reuseLastAccount: false } },
    clients: [
      {
        id: APPLE_CLIENT_ID,
        name: PRODUCT_NAME,
        redirectUris: callbackUris(args.apiOrigin, 'apple'),
        apple: {
          teamId: APPLE_TEAM_ID,
          keyId: APPLE_KEY_ID,
          publicKey: keys.publicJwk,
          notificationUrl: `${args.apiOrigin}/api/auth/apple/notifications`,
        },
      },
    ],
  });
}

async function closeStarted(
  started: readonly PromiseSettledResult<IdpServer>[]
): Promise<void> {
  for (const result of started) {
    if (result.status === 'fulfilled') await result.value.close();
  }
}

async function startIdpPair(
  args: IdpLaunch,
  keys: AppleClientKeys
): Promise<{ readonly google: IdpServer; readonly apple: IdpServer }> {
  const started = await Promise.allSettled([
    startGoogleIdp(args),
    startAppleIdp(args, keys),
  ]);
  const [google, apple] = started;
  if (google.status === 'rejected' || apple.status === 'rejected') {
    await closeStarted(started);
    const failed = google.status === 'rejected' ? google : apple;
    throw failed.status === 'rejected' ? failed.reason : new Error('idp boot');
  }
  return { google: google.value, apple: apple.value };
}

async function localAdminIdentitiesOf(
  google: IdpServer,
  apple: IdpServer
): Promise<LocalAdminIdentity[]> {
  return [
    ...(await localAdminIdentities('google', GOOGLE_CLIENT_ID, google.runtime)),
    ...(await localAdminIdentities('apple', APPLE_CLIENT_ID, apple.runtime)),
  ];
}

function apiEnvOf(
  google: IdpServer,
  apple: IdpServer,
  keys: AppleClientKeys
): Readonly<Record<string, string>> {
  return {
    WEB_CLIENT_GOOGLE_CLIENT_ID: GOOGLE_CLIENT_ID,
    WEB_CLIENT_GOOGLE_CLIENT_SECRET: GOOGLE_CLIENT_SECRET,
    GOOGLE_IDP_ORIGIN: google.url,
    APPLE_IDP_ORIGIN: apple.url,
    APPLE_CLIENT_ID,
    APPLE_TEAM_ID,
    APPLE_KEY_ID,
    APPLE_PRIVATE_JWK: JSON.stringify(keys.privateJwk),
  };
}

export async function startStackIdps(args: IdpLaunch): Promise<StackIdps> {
  const keys = await createAppleClientKeys();
  const { google, apple } = await startIdpPair(args, keys);
  return {
    google,
    apple,
    adminIdentities: await localAdminIdentitiesOf(google, apple),
    apiEnv: apiEnvOf(google, apple, keys),
  };
}
