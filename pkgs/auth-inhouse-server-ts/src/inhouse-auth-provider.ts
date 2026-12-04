import { IDP_PROVIDER_LABEL } from '@pkgs/auth-inhouse-shared-ts/provider-label';
import { buildAuthTrustedOrigins } from '@pkgs/auth-inhouse-shared-ts/trusted-origins';
import type {
  AuthProvider,
  AuthProviderEnv,
  AuthProviderModule,
} from '@pkgs/auth-root-shared-ts/auth-provider-module';
import { OAUTH_PROVIDER_IDS } from '@pkgs/auth-root-shared-ts/sign-in-method';
import { Hono } from 'hono';
import { createAuthApp } from './create-auth-app';
import { createAuthServerAdapter } from './create-auth-server-adapter';
import type { EmailLinkDelivery } from './email-link-delivery';
import type { InhouseAuthConfig } from './inhouse-auth-config';
import { readInhouseAuthConfig } from './inhouse-auth-config';
import { reconcileIdpPostgres } from './reconcile-idp-postgres';
import { createOauthProviders } from './registry';

const AUTH_PATH_PREFIX = '/auth';

export type InhouseAuthProviderOptions = {
  readonly sessionLifetimeMs?: number;
  readonly emailLinks?: (
    env: AuthProviderEnv
  ) => EmailLinkDelivery | Promise<EmailLinkDelivery>;
};

function authAppFor(
  env: AuthProviderEnv,
  config: InhouseAuthConfig,
  options: InhouseAuthProviderOptions,
  emailLinks: EmailLinkDelivery | undefined
): Hono {
  const { sessionLifetimeMs } = options;
  return createAuthApp({
    getSql: env.getSql,
    clock: env.clock,
    createId: env.createId,
    http: env.http,
    secret: config.secret,
    ...(sessionLifetimeMs === undefined ? {} : { sessionLifetimeMs }),
    baseURL: env.apiOrigin,
    publicPathPrefix: env.apiPathPrefix,
    trustedOrigins: buildAuthTrustedOrigins({
      apiBaseURL: env.apiOrigin,
      clientWebOrigins: env.clientOrigins,
      clientSchemes: env.clientSchemes,
    }),
    providers: config.providers,
    onUserChanged: env.onUserChanged,
    onProviderTokenReleased: env.onProviderTokenReleased,
    ...(config.callbackOrigin === undefined
      ? {}
      : { callbackOrigin: config.callbackOrigin }),
    ...(config.syntheticMonitor === undefined
      ? {}
      : { syntheticMonitor: config.syntheticMonitor }),
    ...(emailLinks === undefined ? {} : { emailLinks }),
  });
}

function signInMethodsFor(
  config: InhouseAuthConfig,
  emailLinks: EmailLinkDelivery | undefined
): AuthProvider['signInMethods'] {
  return [
    ...OAUTH_PROVIDER_IDS.filter((id) => config.providers[id] !== undefined),
    ...(emailLinks === undefined ? [] : (['email'] as const)),
  ];
}

async function createInhouseAuthProvider(
  env: AuthProviderEnv,
  options: InhouseAuthProviderOptions
): Promise<AuthProvider> {
  const config = await readInhouseAuthConfig(env);
  const emailLinks = await options.emailLinks?.(env);
  const app = authAppFor(env, config, options, emailLinks);
  const hosted =
    env.apiPathPrefix === '' ? app : new Hono().route(env.apiPathPrefix, app);
  const oauth = createOauthProviders({
    config: config.providers,
    http: env.http,
    clock: env.clock,
  });
  return {
    server: createAuthServerAdapter({
      getSql: env.getSql,
      clock: env.clock,
      createId: env.createId,
      secret: config.secret,
      ...(config.syntheticMonitor === undefined
        ? {}
        : { syntheticMonitor: config.syntheticMonitor }),
    }),
    signInMethods: signInMethodsFor(config, emailLinks),
    handler: {
      pathPrefix: AUTH_PATH_PREFIX,
      fetch: async (request) => await hosted.fetch(request),
    },
    revokeProviderToken: async (released) =>
      (await oauth.get(released.provider)?.revoke(released.refreshToken)) ??
      'rejected',
  };
}

export function inhouseAuthProviderWith(
  options: InhouseAuthProviderOptions
): AuthProviderModule {
  return {
    provider: IDP_PROVIDER_LABEL,
    create: (env) => createInhouseAuthProvider(env, options),
    reconcilePostgres: ({ sqlClient, dbScope }) =>
      reconcileIdpPostgres(sqlClient, {
        dbScope,
        skipAdvisoryLock: true,
        alreadyInTransaction: false,
      }),
  };
}

export const INHOUSE_AUTH_PROVIDER: AuthProviderModule =
  inhouseAuthProviderWith({});

export function inhouseAuthProvider(
  sessionLifetimeMs: number
): AuthProviderModule {
  return inhouseAuthProviderWith({ sessionLifetimeMs });
}
