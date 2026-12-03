import {
  PRODUCT,
  type ProductIdentity,
} from '@libs/product-identity-shared-ts/product-identity';

export function productDescription(name: string): string {
  return `${name} is a place to play board and puzzle games with friends, including chess, in the browser.`;
}

export function renderBrandHtml(
  html: string,
  identity: ProductIdentity = PRODUCT
): string {
  const name = escapeHtml(identity.brand.name);
  return html
    .replaceAll('%BRAND_NAME%', name)
    .replaceAll('%BRAND_MARK%', () => decorativeMark(identity.brand.markSvg))
    .replaceAll('%BRAND_DESCRIPTION%', productDescription(name))
    .replaceAll('%PRODUCT_DOMAIN%', escapeHtml(identity.brand.domain));
}

export function brandHtmlPlugin(identity: ProductIdentity = PRODUCT): {
  readonly name: string;
  readonly transformIndexHtml: (html: string) => string;
} {
  return {
    name: 'product-identity-html',
    transformIndexHtml: (html) => renderBrandHtml(html, identity),
  };
}

function decorativeMark(markSvg: string): string {
  return markSvg.replace(
    /^<svg\b/,
    '<svg aria-hidden="true" focusable="false"'
  );
}

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}
