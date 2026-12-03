import { PRODUCT, type ProductIdentity } from './product-identity.ts';

const PART = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function technicalName(
  parts: readonly string[],
  identity: ProductIdentity = PRODUCT
): string {
  for (const part of parts)
    if (!PART.test(part))
      throw new Error(`technical name part "${part}" is not lower-kebab-case`);
  return [identity.technical.namespace, ...parts].join('-');
}

export function technicalKey(
  key: string,
  separator: '.' | ':' | '_' = '.',
  identity: ProductIdentity = PRODUCT
): string {
  return `${identity.technical.namespace}${separator}${key}`;
}

export function serviceName(
  component:
    | 'server'
    | 'client'
    | 'room-server'
    | 'synthetic-population-worker',
  identity: ProductIdentity = PRODUCT
): string {
  return technicalName([component], identity);
}
