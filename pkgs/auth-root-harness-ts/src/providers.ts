import {
  type Account,
  type BehaviorInput,
  createRuntime,
  type OAuthRuntime,
  type OAuthRuntimeOptions,
} from '@crvouga/mockingbird-service-oauth';
import type { OauthProviderId } from '@pkgs/auth-root-shared-ts/sign-in-method';
import type { Ports } from '@pkgs/harness-root-shared-ts/runtime-types';
import type { HttpClient } from '@pkgs/http-client-shared-ts/types';

import {
  APPLE_CLIENT_ID,
  APPLE_KEY_ID,
  APPLE_ORIGIN,
  APPLE_TEAM_ID,
  EXAMPLE_APP_API,
  EXAMPLE_APP_NAME,
  GOOGLE_CLIENT_ID,
  GOOGLE_CLIENT_SECRET,
  GOOGLE_ORIGIN,
  sharedAppleKeys,
} from './relying-party';

export type DirectoryEntry = {
  readonly handle: string;
  readonly email?: string;
  readonly emailVerified?: boolean;
  readonly hostedDomain?: string;
  readonly realUserStatus?: 0 | 1 | 2;
};

export const GOOGLE_DIRECTORY: readonly DirectoryEntry[] = [
  { handle: 'alice' },
  { handle: 'bob' },
  { handle: 'chris' },
  { handle: 'uma', email: 'uma@unverified.test', emailVerified: false },
  { handle: 'vic', email: 'vic@unverified.test', emailVerified: false },
  {
    handle: 'wendy',
    email: 'wendy@workspace.test',
    hostedDomain: 'workspace.test',
  },
];

export const APPLE_DIRECTORY: readonly DirectoryEntry[] = [
  { handle: 'alice' },
  { handle: 'chris', email: 'chris@gmail.com' },
  { handle: 'uma', email: 'uma@unverified.test' },
  { handle: 'vic', email: 'vic@unverified.test' },
  { handle: 'wendy', email: 'wendy@workspace.test' },
  { handle: 'dan', realUserStatus: 2 },
];

export const DIRECTORIES: Readonly<
  Record<OauthProviderId, readonly DirectoryEntry[]>
> = { google: GOOGLE_DIRECTORY, apple: APPLE_DIRECTORY };

const DEFAULT_DOMAIN: Readonly<Record<OauthProviderId, string>> = {
  google: 'gmail.com',
  apple: 'icloud.com',
};

export function emailOfEntry(
  entry: DirectoryEntry,
  provider: OauthProviderId
): string {
  return entry.email ?? `${entry.handle}@${DEFAULT_DOMAIN[provider]}`;
}

export function accountIdOf(email: string): string {
  return email.toLowerCase().replace(/[^a-z0-9]+/g, '-');
}

function accountOf(entry: DirectoryEntry, provider: OauthProviderId): Account {
  const email = emailOfEntry(entry, provider);
  const id = accountIdOf(email);
  const givenName =
    entry.handle.charAt(0).toUpperCase() + entry.handle.slice(1);
  return {
    id,
    email,
    name: `${givenName} Tester`,
    givenName,
    familyName: 'Tester',
    emailVerified: entry.emailVerified ?? true,
    ...(entry.hostedDomain === undefined
      ? {}
      : { hostedDomain: entry.hostedDomain }),
    ...(entry.realUserStatus === undefined
      ? {}
      : { realUserStatus: entry.realUserStatus }),
    ...(provider === 'apple'
      ? { relayEmail: `${id}@privaterelay.appleid.com` }
      : {}),
  };
}

export type ProviderFaults = {
  readonly tokenEndpoint: 'ok' | 'server_error' | 'invalid_client';
  readonly userinfoEndpoint: 'ok' | 'server_error' | 'unauthorized';
  readonly denyConsent: boolean;
  readonly withholdRefreshToken: boolean;
  readonly stringBooleanClaims: boolean;
  readonly idTokenClockSkewSeconds: number;
  readonly idTokenSignedWithUnknownKey: boolean;
};

export const NO_PROVIDER_FAULTS: ProviderFaults = {
  tokenEndpoint: 'ok',
  userinfoEndpoint: 'ok',
  denyConsent: false,
  withholdRefreshToken: false,
  stringBooleanClaims: false,
  idTokenClockSkewSeconds: 0,
  idTokenSignedWithUnknownKey: false,
};

export type AuthIdp = {
  readonly provider: OauthProviderId;
  readonly origin: string;
  readonly runtime: OAuthRuntime;
  readonly fetch: (request: Request) => Promise<Response>;
  faults(): ProviderFaults;
  setFaults(faults: ProviderFaults): void;
};

export type AuthIdps = Readonly<Record<OauthProviderId, AuthIdp>>;

const TOKEN_PATH: Readonly<Record<OauthProviderId, string>> = {
  google: '/token',
  apple: '/auth/token',
};

function behaviorOf(
  provider: OauthProviderId,
  faults: ProviderFaults
): BehaviorInput {
  return {
    ...(provider === 'apple'
      ? {
          session: { reuseLastAccount: false },
          apple: {
            booleanClaims: faults.stringBooleanClaims ? 'string' : 'boolean',
          },
        }
      : {}),
    ...(faults.denyConsent ? { consent: { error: 'access_denied' } } : {}),
    ...(faults.withholdRefreshToken
      ? { google: { refreshToken: 'never' } }
      : {}),
    tokens: {
      ...(faults.idTokenClockSkewSeconds === 0
        ? {}
        : { idTokenClockSkewSeconds: faults.idTokenClockSkewSeconds }),
      ...(faults.idTokenSignedWithUnknownKey
        ? { idTokenSigningKey: 'unpublished' }
        : {}),
    },
  } as BehaviorInput;
}

function faultRulesOf(provider: OauthProviderId, faults: ProviderFaults) {
  const token =
    faults.tokenEndpoint === 'ok'
      ? []
      : [
          {
            id: 'token',
            method: 'POST',
            pathPrefix: TOKEN_PATH[provider],
            status: faults.tokenEndpoint === 'server_error' ? 500 : 401,
            body: { error: faults.tokenEndpoint },
          },
        ];
  const userinfo =
    provider !== 'google' || faults.userinfoEndpoint === 'ok'
      ? []
      : [
          {
            id: 'userinfo',
            pathPrefix: '/v1/userinfo',
            status: faults.userinfoEndpoint === 'server_error' ? 500 : 401,
            body: { error: faults.userinfoEndpoint },
          },
        ];
  return [...token, ...userinfo];
}

type ProviderClock = NonNullable<OAuthRuntimeOptions['clock']>;

function providerClock(ports: Ports): ProviderClock {
  const now = (): number => ports.clock.now();
  return {
    now,
    set: () => undefined,
    advance: () => undefined,
    freeze: () => undefined,
    unfreeze: () => undefined,
    reset: () => undefined,
    state: () => ({ now: now(), frozen: false, offsetMs: 0 }),
  };
}

function startIdp(
  provider: OauthProviderId,
  options: Pick<
    OAuthRuntimeOptions,
    'clients' | 'clock' | 'issuer' | 'webhooks'
  >
): AuthIdp {
  const runtime = createRuntime({
    provider,
    ...options,
    accounts: DIRECTORIES[provider].map((entry) => accountOf(entry, provider)),
    behavior: behaviorOf(provider, NO_PROVIDER_FAULTS),
  });
  let current = NO_PROVIDER_FAULTS;
  return {
    provider,
    origin: options.issuer ?? '',
    runtime,
    fetch: async (request) => await runtime.fetch(request),
    faults: () => current,
    setFaults: (faults) => {
      current = faults;
      runtime.instance().configureBehavior(behaviorOf(provider, faults));
      runtime.faults.clear();
      for (const rule of faultRulesOf(provider, faults))
        runtime.faults.add(rule);
    },
  };
}

export async function startIdpNodes(args: {
  readonly ports: Ports;
  readonly egress: HttpClient;
}): Promise<AuthIdps> {
  const apple = await sharedAppleKeys();
  const clock = providerClock(args.ports);
  return {
    google: startIdp('google', {
      clock,
      issuer: GOOGLE_ORIGIN,
      clients: [
        {
          id: GOOGLE_CLIENT_ID,
          name: EXAMPLE_APP_NAME,
          secret: GOOGLE_CLIENT_SECRET,
          redirectUris: [`${EXAMPLE_APP_API}/auth/callback/google`],
        },
      ],
    }),
    apple: startIdp('apple', {
      clock,
      issuer: APPLE_ORIGIN,
      webhooks: {
        fetch: async (request) =>
          await args.egress.fetch(request.url, {
            method: request.method,
            headers: request.headers,
            body: await request.text(),
          }),
      },
      clients: [
        {
          id: APPLE_CLIENT_ID,
          name: EXAMPLE_APP_NAME,
          redirectUris: [`${EXAMPLE_APP_API}/auth/callback/apple`],
          apple: {
            teamId: APPLE_TEAM_ID,
            keyId: APPLE_KEY_ID,
            publicKey: { ...apple.publicJwk },
            notificationUrl: `${EXAMPLE_APP_API}/auth/apple/notifications`,
          },
        },
      ],
    }),
  };
}

export function idpForUrl(idps: AuthIdps, url: string): AuthIdp | null {
  if (url.startsWith(GOOGLE_ORIGIN)) return idps.google;
  if (url.startsWith(APPLE_ORIGIN)) return idps.apple;
  return null;
}

export function accountAt(idp: AuthIdp, email: string): Account | null {
  const found = idp.runtime
    .instance()
    .accounts.list({ order: 'oldest' })
    .find(({ value }) => value.email === email);
  return found?.value ?? null;
}
