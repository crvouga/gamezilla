import type { ProductIdentity } from '@libs/product-identity-shared-ts/product-identity';
import { APPLE_BRAND_ARTIFACTS } from './brand-artifact-apple.ts';
import { WEB_BRAND_ARTIFACTS } from './brand-artifact-web.ts';

export type BrandArtifact = {
  readonly path: string;
  readonly render: (identity: ProductIdentity, canvas: string) => string;
};

export const BRAND_ARTIFACTS: readonly BrandArtifact[] = [
  ...WEB_BRAND_ARTIFACTS,
  ...APPLE_BRAND_ARTIFACTS,
];
