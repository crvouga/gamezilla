import { createBoundedCache } from '@pkgs/ui-root-shared-ts/bounded-cache';

const CAPACITY_PER_KIND = 32;

type Locale = string | undefined;

function stableOptions(options: object | undefined): string {
  if (options === undefined) return '';
  return JSON.stringify(
    Object.entries(options)
      .filter(([, value]) => value !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
  );
}

function formatterCache<Options extends object, Formatter>(
  create: (locale: Locale, options: Options | undefined) => Formatter
): (locale: Locale, options?: Options) => Formatter {
  const cache = createBoundedCache<string, Formatter>(CAPACITY_PER_KIND);
  return (locale, options) => {
    const key = `${locale ?? ''}\u0000${stableOptions(options)}`;
    const cached = cache.get(key);
    if (cached !== undefined) return cached;
    const created = create(locale, options);
    cache.set(key, created);
    return created;
  };
}

export const dateTimeFormat = formatterCache<
  Intl.DateTimeFormatOptions,
  Intl.DateTimeFormat
>((locale, options) => new Intl.DateTimeFormat(locale, options));

export const numberFormat = formatterCache<
  Intl.NumberFormatOptions,
  Intl.NumberFormat
>((locale, options) => new Intl.NumberFormat(locale, options));

export const pluralRules = formatterCache<
  Intl.PluralRulesOptions,
  Intl.PluralRules
>((locale, options) => new Intl.PluralRules(locale, options));

export const collator = formatterCache<Intl.CollatorOptions, Intl.Collator>(
  (locale, options) => new Intl.Collator(locale, options)
);

export const relativeTimeFormat = formatterCache<
  Intl.RelativeTimeFormatOptions,
  Intl.RelativeTimeFormat
>((locale, options) => new Intl.RelativeTimeFormat(locale, options));

export const listFormat = formatterCache<
  Intl.ListFormatOptions,
  Intl.ListFormat
>((locale, options) => new Intl.ListFormat(locale, options));
