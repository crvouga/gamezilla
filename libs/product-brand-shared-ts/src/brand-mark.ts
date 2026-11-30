import {
  PRODUCT,
  type ProductIdentity,
} from '@libs/product-identity-shared-ts/product-identity';

export function renderBrandMark(identity: ProductIdentity = PRODUCT): string {
  const title = identity.brand.name.replaceAll(
    /[&<>"']/g,
    (character) =>
      ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&apos;',
      })[character] ?? character
  );
  const opening = /<svg\b[^>]*>/.exec(identity.brand.markSvg);
  if (opening === null)
    throw new Error('Brand mark artwork has no opening <svg> tag');
  const at = opening.index + opening[0].length;
  const svg = identity.brand.markSvg;
  return `${svg.slice(0, at)}<title>${title}</title>${svg.slice(at)}\n`;
}

export function brandMarkSource(identity: ProductIdentity = PRODUCT): string {
  return `data:image/svg+xml,${encodeURIComponent(renderBrandMark(identity))}`;
}
