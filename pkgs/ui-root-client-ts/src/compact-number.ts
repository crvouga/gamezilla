import { createBoundedCache } from '@pkgs/ui-root-shared-ts/bounded-cache';

const FORMATTER_CAPACITY = 8;
const FALLBACK_LOCALE = 'en';
const formatters = createBoundedCache<string, Intl.NumberFormat>(
  FORMATTER_CAPACITY
);

function createFormatter(locale: string): Intl.NumberFormat {
  return new Intl.NumberFormat(locale, {
    notation: 'compact',
    maximumFractionDigits: 1,
  });
}

function createFormatterOrFallback(locale: string): Intl.NumberFormat {
  try {
    return createFormatter(locale);
  } catch {
    return createFormatter(FALLBACK_LOCALE);
  }
}

function formatterFor(locale: string): Intl.NumberFormat {
  const cached = formatters.get(locale);
  if (cached !== undefined) return cached;
  const formatter = createFormatterOrFallback(locale);
  formatters.set(locale, formatter);
  return formatter;
}

export function formatCompactNumber(value: number, locale: string): string {
  return formatterFor(locale).format(value);
}
