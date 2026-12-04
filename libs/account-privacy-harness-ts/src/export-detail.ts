export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function parseExportDetail(
  raw: string | null | undefined
): Record<string, unknown> {
  const parsed: unknown = JSON.parse(raw ?? '{}');
  if (!isRecord(parsed))
    throw new TypeError('personal-data export detail is not a JSON object');
  return parsed;
}

export function exportDetailCategories(
  detail: Record<string, unknown>
): Record<string, unknown> {
  const categories = detail['categories'];
  if (!isRecord(categories))
    throw new TypeError('personal-data export categories are not an object');
  return categories;
}
