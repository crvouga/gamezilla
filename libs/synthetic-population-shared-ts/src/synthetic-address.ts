import { NAMESPACE } from '@libs/product-identity-shared-ts/product-identity';

export const SYNTHETIC_ADDRESS_DOMAIN = `synthetic.${NAMESPACE}.invalid`;

export function syntheticAddress(userId: string): string {
  return `${userId}@${SYNTHETIC_ADDRESS_DOMAIN}`;
}

export function isSyntheticAddress(email: string): boolean {
  const address = email.trim().toLowerCase();
  const at = address.lastIndexOf('@');
  return at > 0 && address.slice(at + 1) === SYNTHETIC_ADDRESS_DOMAIN;
}
