import type { ProviderTokenRevocation } from '@pkgs/auth-root-shared-ts/auth-provider-module';
import type {
  OauthProviderId,
  SignInMethodId,
} from '@pkgs/auth-root-shared-ts/sign-in-method';

export type ProviderIdentity = {
  readonly provider: SignInMethodId;
  readonly providerUserId: string;
  readonly email: string | null;
  readonly emailVerified: boolean;
  readonly isPrivateEmail: boolean;
  readonly name: string | null;
  readonly picture: string | null;
  readonly accessToken: string | null;
  readonly refreshToken: string | null;
};

export type ProviderCallback = {
  readonly code: string;
  readonly user: string | null;
};

export type ProviderAuthorizeArgs = {
  readonly redirectUri: string;
  readonly state: string;
  readonly codeVerifier: string;
  readonly nonce: string;
};

export type ProviderExchangeArgs = {
  readonly redirectUri: string;
  readonly callback: ProviderCallback;
  readonly codeVerifier: string;
  readonly nonce: string;
};

export type OauthProviderAdapter = {
  readonly id: OauthProviderId;
  readonly callbackMethod: 'GET' | 'POST';
  authorizationUrl(args: ProviderAuthorizeArgs): Promise<string>;
  exchange(args: ProviderExchangeArgs): Promise<ProviderIdentity>;
  revoke(refreshToken: string): Promise<ProviderTokenRevocation>;
};

export function revocationOf(status: number): ProviderTokenRevocation {
  if (status >= 200 && status < 300) return 'revoked';
  return status >= 400 && status < 500 && status !== 429
    ? 'rejected'
    : 'unavailable';
}

export function claimFlag(value: unknown): boolean {
  return value === true || value === 'true';
}

export function claimString(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}
