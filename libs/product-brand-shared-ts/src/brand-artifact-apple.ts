import type { ProductIdentity } from '@libs/product-identity-shared-ts/product-identity';
import type { BrandArtifact } from './brand-artifacts.ts';
import { renderBrandMark } from './brand-mark.ts';

function swiftString(value: string): string {
  let out = '';
  for (const char of value) {
    const code = char.codePointAt(0) ?? 0;
    if (char === '"' || char === '\\') out += `\\${char}`;
    else if (code < 0x20 || code === 0x7f) out += `\\u{${code.toString(16)}}`;
    else out += char;
  }
  return `"${out}"`;
}

function xcconfigValue(name: string, value: string): string {
  if (/[\n\r$]|\/\/|^\s|\s$/.test(value))
    throw new Error(`${name} cannot be written to an xcconfig: ${value}`);
  return value;
}

function renderSwift(identity: ProductIdentity): string {
  return [
    'enum ProductIdentity {',
    `  static let displayName = ${swiftString(identity.brand.name)}`,
    '}',
    '',
  ].join('\n');
}

function renderXcconfig(identity: ProductIdentity): string {
  return [
    `PRODUCT_IDENTITY_DISPLAY_NAME = ${xcconfigValue('brand.name', identity.brand.name)}`,
    '',
    `PRODUCT_IDENTITY_BUNDLE_ID = ${xcconfigValue('external.appleBundleId', identity.external.appleBundleId)}`,
    '',
  ].join('\n');
}

export const APPLE_BRAND_ARTIFACTS: readonly BrandArtifact[] = [
  {
    path: 'apps/product-client-swift/src/assets.xcassets/brand-mark.imageset/mark.svg',
    render: renderBrandMark,
  },
  {
    path: 'apps/product-client-swift/src/product-identity.generated.swift',
    render: renderSwift,
  },
  {
    path: 'apps/product-client-swift/config/product-identity.generated.xcconfig',
    render: renderXcconfig,
  },
];
