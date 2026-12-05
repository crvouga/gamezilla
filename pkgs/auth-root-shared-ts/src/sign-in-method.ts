export const OAUTH_PROVIDER_IDS = ['google', 'apple'] as const;

export type OauthProviderId = (typeof OAUTH_PROVIDER_IDS)[number];

export type SignInMethodId = OauthProviderId | 'email';

export function isSignInMethodId(raw: string): raw is SignInMethodId {
  return raw === 'email' || isOauthProviderId(raw);
}

export function isOauthProviderId(raw: string): raw is OauthProviderId {
  return OAUTH_PROVIDER_IDS.some((providerId) => providerId === raw);
}
