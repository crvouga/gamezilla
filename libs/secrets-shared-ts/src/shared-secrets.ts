import { FOUNDATION_SECRETS } from '@libs/infra-shared-ts/foundation-secrets';
import { GLOBAL } from '@libs/infra-shared-ts/global';

export const SHARED_SECRETS_ENV: string = GLOBAL.infisical.shared_env;

export const SHARED_SECRET_NAMES: readonly string[] = [
  ...FOUNDATION_SECRETS.shared,
  ...FOUNDATION_SECRETS.shared_derived,
  ...FOUNDATION_SECRETS.bootstrap,
];

export function isSharedSecret(name: string): boolean {
  return SHARED_SECRET_NAMES.includes(name);
}
