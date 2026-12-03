import type { OauthProviderId } from '@pkgs/auth-root-shared-ts/sign-in-method';

export const AUTH_SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
export const AUTH_OAUTH_STATE_TTL_MS = 10 * 60 * 1000;
export const AUTH_LINK_TICKET_TTL_MS = 10 * 60 * 1000;
export const AUTH_PENDING_LINK_TTL_MS = 10 * 60 * 1000;
export const AUTH_EMAIL_LINK_TTL_MS = 10 * 60 * 1000;
export const AUTH_EMAIL_LINK_REQUEST_LIMIT = 10;
export const AUTH_EMAIL_LINK_WINDOW_MS = 10 * 60 * 1000;
export const AUTH_SET_TOKEN_HEADER = 'set-auth-token';

export const IDP_PROVIDER_GOOGLE = 'google' satisfies OauthProviderId;
export const IDP_PROVIDER_APPLE = 'apple' satisfies OauthProviderId;

export type GoogleOauthEndpoints = {
  readonly authorizeUrl: string;
  readonly tokenUrl: string;
  readonly userinfoUrl: string;
  readonly revokeUrl: string;
};

export const GOOGLE_PRODUCTION_ENDPOINTS: GoogleOauthEndpoints = {
  authorizeUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
  tokenUrl: 'https://oauth2.googleapis.com/token',
  userinfoUrl: 'https://openidconnect.googleapis.com/v1/userinfo',
  revokeUrl: 'https://oauth2.googleapis.com/revoke',
};

export type AppleOauthEndpoints = {
  readonly authorizeUrl: string;
  readonly tokenUrl: string;
  readonly jwksUrl: string;
  readonly revokeUrl: string;
};

export const APPLE_CLIENT_SECRET_AUDIENCE = 'https://appleid.apple.com';

export const AUTH_CALLBACK_PARAM = {
  code: 'code',
  error: 'error',
  linkRequired: 'link_required',
  linkProviders: 'link_providers',
  linkEmail: 'link_email',
  linkProvider: 'link_provider',
  emailLink: 'email_link',
} as const;
