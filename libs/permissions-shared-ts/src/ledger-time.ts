export function ledgerTimeMs(value: unknown): number {
  if (value instanceof Date) return value.getTime();
  if (typeof value === 'number') return value;
  if (typeof value !== 'string') return Number.NaN;
  const iso = value
    .trim()
    .replace(' ', 'T')
    .replace(/([+-]\d{2})$/, '$1:00');
  return Date.parse(iso);
}

export function unitsSince(
  rows: readonly { readonly amount: unknown; readonly consumed_at: unknown }[],
  startMs: number
): number {
  let used = 0;
  for (const row of rows) {
    if (ledgerTimeMs(row.consumed_at) >= startMs) used += Number(row.amount);
  }
  return used;
}
