import type {
  AppleOauthEndpoints,
  GoogleOauthEndpoints,
} from '@pkgs/auth-inhouse-shared-ts/auth-constants';
import { GOOGLE_PRODUCTION_ENDPOINTS } from '@pkgs/auth-inhouse-shared-ts/auth-constants';
import { IDP_PROVIDER_LABEL } from '@pkgs/auth-inhouse-shared-ts/provider-label';
import type { AuthProviderEnv } from '@pkgs/auth-root-shared-ts/auth-provider-module';
import { AuthProviderConfigError } from '@pkgs/auth-root-shared-ts/auth-provider-module';
import type { AppleProviderConfig } from './apple-oauth';
import { isRecordLike } from './json-record';
import type { OauthProvidersConfig } from './registry';
import type { SyntheticMonitorConfig } from './synthetic-monitor';

export const INHOUSE_AUTH_SECRET = {
  secret: 'AUTH_SECRET',
  googleClientId: 'WEB_CLIENT_GOOGLE_CLIENT_ID',
  googleClientSecret: 'WEB_CLIENT_GOOGLE_CLIENT_SECRET',
  googleIdpOrigin: 'GOOGLE_IDP_ORIGIN',
  appleIdpOrigin: 'APPLE_IDP_ORIGIN',
  appleClientId: 'APPLE_CLIENT_ID',
  appleTeamId: 'APPLE_TEAM_ID',
  appleKeyId: 'APPLE_KEY_ID',
  applePrivateJwk: 'APPLE_PRIVATE_JWK',
  syntheticMonitorToken: 'SYNTHETIC_MONITOR_TOKEN',
  oauthCallbackOrigin: 'OAUTH_CALLBACK_ORIGIN',
} as const;

const MIN_SYNTHETIC_MONITOR_TOKEN_LENGTH = 32;

export type InhouseAuthConfig = {
  readonly secret: string;
  readonly providers: OauthProvidersConfig;
  readonly syntheticMonitor?: SyntheticMonitorConfig;
  readonly callbackOrigin?: string;
};

function configError(message: string): AuthProviderConfigError {
  return new AuthProviderConfigError(IDP_PROVIDER_LABEL, message);
}

function trimOrigin(origin: string): string {
  return origin.replace(/\/$/, '');
}

export function googleEndpointsFor(
  idpOrigin: string | null
): GoogleOauthEndpoints {
  if (idpOrigin === null) return GOOGLE_PRODUCTION_ENDPOINTS;
  const base = trimOrigin(idpOrigin);
  return {
    authorizeUrl: `${base}/o/oauth2/v2/auth`,
    tokenUrl: `${base}/token`,
    userinfoUrl: `${base}/v1/userinfo`,
    revokeUrl: `${base}/revoke`,
  };
}

export function appleEndpointsFor(idpOrigin: string): AppleOauthEndpoints {
  const base = trimOrigin(idpOrigin);
  return {
    authorizeUrl: `${base}/auth/authorize`,
    tokenUrl: `${base}/auth/token`,
    jwksUrl: `${base}/auth/keys`,
    revokeUrl: `${base}/auth/revoke`,
  };
}

async function readGoogle(
  env: AuthProviderEnv
): Promise<OauthProvidersConfig['google']> {
  const [clientId, clientSecret, idpOrigin] = await Promise.all([
    env.readSecret(INHOUSE_AUTH_SECRET.googleClientId),
    env.readSecret(INHOUSE_AUTH_SECRET.googleClientSecret),
    env.readSecret(INHOUSE_AUTH_SECRET.googleIdpOrigin),
  ]);
  if (clientId === null || clientSecret === null) return undefined;
  return {
    clientId,
    clientSecret,
    endpoints: googleEndpointsFor(idpOrigin),
  };
}

function parseJwk(raw: string): Record<string, unknown> {
  const message = `${INHOUSE_AUTH_SECRET.applePrivateJwk} is not a JSON JWK`;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (isRecordLike(parsed)) return parsed;
  } catch {
    throw configError(message);
  }
  throw configError(message);
}

async function readApple(
  env: AuthProviderEnv
): Promise<AppleProviderConfig | undefined> {
  const values = await Promise.all(
    [
      INHOUSE_AUTH_SECRET.appleIdpOrigin,
      INHOUSE_AUTH_SECRET.appleClientId,
      INHOUSE_AUTH_SECRET.appleTeamId,
      INHOUSE_AUTH_SECRET.appleKeyId,
      INHOUSE_AUTH_SECRET.applePrivateJwk,
    ].map((name) => env.readSecret(name))
  );
  if (values.every((value) => value === null)) return undefined;
  if (env.isProduction) {
    throw configError(
      'Sign in with Apple is mock-only: APPLE_* bindings are refused in production'
    );
  }
  const [origin, clientId, teamId, keyId, jwk] = values;
  if (
    origin == null ||
    clientId == null ||
    teamId == null ||
    keyId == null ||
    jwk == null
  ) {
    throw configError(
      'APPLE_IDP_ORIGIN, APPLE_CLIENT_ID, APPLE_TEAM_ID, APPLE_KEY_ID and APPLE_PRIVATE_JWK go together'
    );
  }
  return {
    clientId,
    teamId,
    keyId,
    privateJwk: parseJwk(jwk),
    issuer: trimOrigin(origin),
    endpoints: appleEndpointsFor(origin),
  };
}

async function readSyntheticMonitor(
  env: AuthProviderEnv
): Promise<SyntheticMonitorConfig | undefined> {
  const token = (
    await env.readSecret(INHOUSE_AUTH_SECRET.syntheticMonitorToken)
  )?.trim();
  if (token === undefined || token.length === 0) return undefined;
  if (token.length < MIN_SYNTHETIC_MONITOR_TOKEN_LENGTH) {
    throw configError(
      `${INHOUSE_AUTH_SECRET.syntheticMonitorToken} must be at least ${String(MIN_SYNTHETIC_MONITOR_TOKEN_LENGTH)} characters`
    );
  }
  return { token };
}

function httpOrigin(raw: string, name: string): string {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw configError(`${name}: "${raw}" is not a URL`);
  }
  const bare = trimOrigin(raw);
  if (!/^https?:$/.test(url.protocol) || url.origin !== bare) {
    throw configError(`${name}: "${raw}" must be a bare http(s) origin`);
  }
  return url.origin;
}

async function readCallbackOrigin(
  env: AuthProviderEnv
): Promise<string | undefined> {
  const origin = await env.readSecret(INHOUSE_AUTH_SECRET.oauthCallbackOrigin);
  return origin === null
    ? undefined
    : httpOrigin(origin, INHOUSE_AUTH_SECRET.oauthCallbackOrigin);
}

export async function readInhouseAuthConfig(
  env: AuthProviderEnv
): Promise<InhouseAuthConfig> {
  const secret = await env.readSecret(INHOUSE_AUTH_SECRET.secret);
  if (secret === null) {
    throw configError(`${INHOUSE_AUTH_SECRET.secret} is required`);
  }
  const [google, apple, syntheticMonitor, callbackOrigin] = await Promise.all([
    readGoogle(env),
    readApple(env),
    readSyntheticMonitor(env),
    readCallbackOrigin(env),
  ]);
  return {
    secret,
    providers: {
      ...(google === undefined ? {} : { google }),
      ...(apple === undefined ? {} : { apple }),
    },
    ...(syntheticMonitor === undefined ? {} : { syntheticMonitor }),
    ...(callbackOrigin === undefined ? {} : { callbackOrigin }),
  };
}
