export const AUTH_ERROR = {
  cancelled: 'cancelled',
  providerFailed: 'provider_failed',
  identityAlreadyLinked: 'identity_already_linked',
  providerAlreadyLinked: 'provider_already_linked',
  lastIdentity: 'last_identity',
  linkMismatch: 'link_mismatch',
  expired: 'expired',
} as const;

export type AuthErrorCode = (typeof AUTH_ERROR)[keyof typeof AUTH_ERROR];

const ERROR_CODES = new Set<string>(Object.values(AUTH_ERROR));

export function isAuthErrorCode(raw: string): raw is AuthErrorCode {
  return ERROR_CODES.has(raw);
}
