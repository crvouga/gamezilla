export const HARNESS_BROWSER_PAGE_CLASS = 'harness-browser-page';

export function documentCss(html: string): string {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  return [...doc.querySelectorAll('style')]
    .map((style) => style.textContent)
    .join('\n');
}

export function scopePageCss(css: string): string {
  const trimmed = css.trim();
  if (trimmed === '') return '';
  const rooted = trimmed.replace(
    /(^|[^-\w.#])(:root|html|body)(?![\w-])/g,
    (_match, prefix: string) => `${prefix}:scope`
  );
  const sized = rooted.replace(/\b100(?:d|s|l)?v[hw]\b/g, '100%');
  return `@scope (.${HARNESS_BROWSER_PAGE_CLASS}) {\n${sized}\n}`;
}
