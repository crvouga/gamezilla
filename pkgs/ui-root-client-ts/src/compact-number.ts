import { numberFormat } from '@pkgs/intl-format-client-ts/intl-format';

const FALLBACK_LOCALE = 'en';

function createFormatter(locale: string): Intl.NumberFormat {
  return numberFormat(locale, {
    notation: 'compact',
    maximumFractionDigits: 1,
  });
}

function formatterFor(locale: string): Intl.NumberFormat {
  try {
    return createFormatter(locale);
  } catch {
    return createFormatter(FALLBACK_LOCALE);
  }
}

export function formatCompactNumber(value: number, locale: string): string {
  return formatterFor(locale).format(value);
}
