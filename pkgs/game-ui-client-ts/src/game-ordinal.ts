import { pluralRules } from '@pkgs/intl-format-client-ts/intl-format';

const FALLBACK_LOCALE = 'en';

type OrdinalSuffixes = Readonly<Partial<Record<Intl.LDMLPluralRule, string>>>;

const SUFFIXES: Readonly<Record<string, OrdinalSuffixes>> = {
  en: { one: 'st', two: 'nd', few: 'rd', other: 'th' },
};

function rulesFor(locale: string): Intl.PluralRules {
  try {
    return pluralRules(locale, { type: 'ordinal' });
  } catch {
    return pluralRules(FALLBACK_LOCALE, { type: 'ordinal' });
  }
}

export function formatOrdinal(place: number, locale: string): string {
  const language = locale.split('-')[0]?.toLowerCase() ?? '';
  const suffixes = SUFFIXES[language];
  if (suffixes === undefined) return String(place);
  const suffix = suffixes[rulesFor(locale).select(place)] ?? suffixes.other;
  return `${place}${suffix ?? ''}`;
}
