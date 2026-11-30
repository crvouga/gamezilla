import type { AuthErrorCode } from '@pkgs/auth-root-shared-ts/auth-error-code';
import { AUTH_ERROR } from '@pkgs/auth-root-shared-ts/auth-error-code';
import type { OauthProviderId } from '@pkgs/auth-root-shared-ts/sign-in-method';
import type { SeenIdentity } from './model';
import type { AuthIdp, ProviderFaults } from './providers';
import { accountAt } from './providers';
import { APPLE_CLIENT_ID, GOOGLE_CLIENT_ID } from './relying-party';
import type { AuthStore, ProviderAnswers } from './types';

const TOLERANCE_S = 60;
const MAX_FUTURE_IAT_S = 300;
const ID_TOKEN_LIFETIME_S = 3600;

export function clientIdOf(provider: OauthProviderId): string {
  return provider === 'apple' ? APPLE_CLIENT_ID : GOOGLE_CLIENT_ID;
}

export type ProviderGrant = {
  readonly subject: string;
  readonly granted: boolean;
  readonly emailChoice: 'share' | 'hide' | null;
};

export async function grantOf(
  idp: AuthIdp,
  provider: OauthProviderId,
  accountId: string
): Promise<ProviderGrant> {
  const grant = await idp.runtime
    .instance()
    .grant(clientIdOf(provider), accountId);
  if (grant === null) throw new Error(`${provider} has no ${accountId}`);
  return grant;
}

export async function seenIdentity(
  store: AuthStore,
  provider: OauthProviderId,
  answers: Pick<ProviderAnswers, 'email' | 'emailChoice'>
): Promise<SeenIdentity | null> {
  const idp = store.idps[provider];
  const account = accountAt(idp, answers.email);
  if (account === null) return null;
  const grant = await grantOf(idp, provider, account.id);
  if (provider === 'google') {
    return {
      provider,
      sub: grant.subject,
      email: account.email,
      verified: account.emailVerified ?? true,
      isPrivate: false,
    };
  }
  const hide = (grant.emailChoice ?? answers.emailChoice) === 'hide';
  return {
    provider,
    sub: grant.subject,
    email: hide ? (account.relayEmail ?? null) : account.email,
    verified: true,
    isPrivate: hide,
  };
}

async function consentShown(
  store: AuthStore,
  provider: OauthProviderId,
  email: string
): Promise<boolean> {
  if (provider === 'apple') return true;
  const idp = store.idps.google;
  const account = accountAt(idp, email);
  if (account === null) return true;
  return !(await grantOf(idp, provider, account.id)).granted;
}

function exchangeFails(
  provider: OauthProviderId,
  faults: ProviderFaults
): boolean {
  if (faults.tokenEndpoint !== 'ok') return true;
  if (provider === 'google') return faults.userinfoEndpoint !== 'ok';
  const skew = faults.idTokenClockSkewSeconds;
  return (
    faults.idTokenSignedWithUnknownKey ||
    skew > MAX_FUTURE_IAT_S ||
    skew + ID_TOKEN_LIFETIME_S <= -TOLERANCE_S
  );
}

export async function providerVerdict(
  store: AuthStore,
  provider: OauthProviderId,
  answers: ProviderAnswers,
  seen: SeenIdentity | null
): Promise<AuthErrorCode | null> {
  if (seen === null) return AUTH_ERROR.cancelled;
  const faults = store.idps[provider].faults();
  if (faults.denyConsent) return AUTH_ERROR.cancelled;
  if (
    answers.consent === 'deny' &&
    (await consentShown(store, provider, answers.email))
  ) {
    return AUTH_ERROR.cancelled;
  }
  return exchangeFails(provider, faults) ? AUTH_ERROR.providerFailed : null;
}
