import { PRODUCT, type ProductIdentity } from './product-identity.ts';

export function brandHost(
  label?: string,
  identity: ProductIdentity = PRODUCT
): string {
  return label === undefined || label === ''
    ? identity.brand.domain
    : `${label}.${identity.brand.domain}`;
}

export function brandOrigin(
  label?: string,
  identity: ProductIdentity = PRODUCT
): string {
  return `https://${brandHost(label, identity)}`;
}

export function webOrigin(identity: ProductIdentity = PRODUCT): string {
  return brandOrigin('www', identity);
}

export function apiHost(identity: ProductIdentity = PRODUCT): string {
  return brandHost('api', identity);
}
