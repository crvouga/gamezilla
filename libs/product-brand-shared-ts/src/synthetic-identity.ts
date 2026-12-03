import {
  PRODUCT,
  type ProductIdentity,
} from '@libs/product-identity-shared-ts/product-identity';

export function syntheticIdentity(
  identity: ProductIdentity = PRODUCT
): ProductIdentity {
  return {
    ...identity,
    brand: {
      ...identity.brand,
      name: 'Northwind Arcade',
      shortName: 'Northwind',
      domain: 'northwind.example',
      securityContact: 'mailto:security@northwind.example',
      markSvg:
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><circle cx="16" cy="16" r="12" fill="#0000ff"/></svg>',
    },
  };
}
