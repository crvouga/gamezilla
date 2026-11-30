const FALLBACK_LOCALE = 'en';

const formatters = new Map<string, Intl.NumberFormat>();

function createFormatter(locale: string): Intl.NumberFormat {
  return new Intl.NumberFormat(locale, {
    notation: 'compact',
    maximumFractionDigits: 1,
  });
}

function formatterFor(locale: string): Intl.NumberFormat {
  const cached = formatters.get(locale);
  if (cached !== undefined) return cached;
  let formatter: Intl.NumberFormat;
  try {
    formatter = createFormatter(locale);
  } catch {
    formatter = formatterFor(FALLBACK_LOCALE);
  }
  formatters.set(locale, formatter);
  return formatter;
}

export function formatCompactNumber(value: number, locale: string): string {
  return formatterFor(locale).format(value);
}
