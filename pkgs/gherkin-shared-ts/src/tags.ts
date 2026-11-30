import parseTagExpression from '@cucumber/tag-expressions';

export type TagFilter = (tags: readonly string[]) => boolean;

export function tagFilter(expression: string | undefined): TagFilter {
  const text = expression?.trim() ?? '';
  if (text.length === 0) return () => true;
  const parsed = parseTagExpression(text);
  return (tags) => parsed.evaluate([...tags]);
}

export const DOMAIN_TAG = '@domain:';

export const SYNTHETIC_TAG = '@synthetic';

export function domainOf(tags: readonly string[]): string | null {
  const tag = tags.find((t) => t.startsWith(DOMAIN_TAG));
  return tag === undefined ? null : tag.slice(DOMAIN_TAG.length);
}

export function isSyntheticFeatureSource(text: string): boolean {
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (line.startsWith('Feature:') || line.startsWith('Feature :')) {
      return false;
    }
    if (!line.startsWith('@')) continue;
    if (line.split(/\s+/).includes(SYNTHETIC_TAG)) return true;
  }
  return false;
}
