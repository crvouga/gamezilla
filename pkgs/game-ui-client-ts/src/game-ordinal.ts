import { createBoundedCache } from '@pkgs/ui-root-shared-ts/bounded-cache';

const RULES_CAPACITY = 8;
const FALLBACK_LOCALE = 'en';

type OrdinalSuffixes = Readonly<Partial<Record<Intl.LDMLPluralRule, string>>>;

const SUFFIXES: Readonly<Record<string, OrdinalSuffixes>> = {
  en: { one: 'st', two: 'nd', few: 'rd', other: 'th' },
};

const rules = createBoundedCache<string, Intl.PluralRules>(RULES_CAPACITY);

function createRules(locale: string): Intl.PluralRules {
  try {
    return new Intl.PluralRules(locale, { type: 'ordinal' });
  } catch {
    return new Intl.PluralRules(FALLBACK_LOCALE, { type: 'ordinal' });
  }
}

function rulesFor(locale: string): Intl.PluralRules {
  const cached = rules.get(locale);
  if (cached !== undefined) return cached;
  const created = createRules(locale);
  rules.set(locale, created);
  return created;
}

export function formatOrdinal(place: number, locale: string): string {
  const language = locale.split('-')[0]?.toLowerCase() ?? '';
  const suffixes = SUFFIXES[language];
  if (suffixes === undefined) return String(place);
  const suffix = suffixes[rulesFor(locale).select(place)] ?? suffixes.other;
  return `${place}${suffix ?? ''}`;
}
