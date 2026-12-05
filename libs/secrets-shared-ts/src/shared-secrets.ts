import { FOUNDATION_SECRETS } from '@libs/infra-shared-ts/foundation-secrets';

export const SHARED_SECRETS_ENV = 'shared';

export const SHARED_SECRET_NAMES: readonly string[] = [
  ...FOUNDATION_SECRETS.shared,
  ...FOUNDATION_SECRETS.shared_derived,
  ...FOUNDATION_SECRETS.bootstrap,
];

export function isSharedSecret(name: string): boolean {
  return SHARED_SECRET_NAMES.includes(name);
}
