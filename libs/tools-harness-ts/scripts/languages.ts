export type LanguageSpec = {
  readonly suffix: string;
  readonly sources: readonly string[];
  readonly supported: boolean;
  readonly declaresPlatforms: boolean;
};

export const LANGUAGES = {
  typescript: {
    suffix: 'ts',
    sources: ['.ts', '.tsx', '.mts', '.cts'],
    supported: true,
    declaresPlatforms: false,
  },
  swift: {
    suffix: 'swift',
    sources: ['.swift'],
    supported: true,
    declaresPlatforms: true,
  },
  rust: {
    suffix: 'rust',
    sources: ['.rs'],
    supported: false,
    declaresPlatforms: true,
  },
  kotlin: {
    suffix: 'kotlin',
    sources: ['.kt', '.kts'],
    supported: false,
    declaresPlatforms: true,
  },
  go: {
    suffix: 'go',
    sources: ['.go'],
    supported: false,
    declaresPlatforms: true,
  },
} as const satisfies Readonly<Record<string, LanguageSpec>>;

export type Language = keyof typeof LANGUAGES;

export const NEUTRAL = 'neutral';

export type DeclaredLanguage = Language | typeof NEUTRAL;

export function isLanguage(value: unknown): value is Language {
  return typeof value === 'string' && Object.hasOwn(LANGUAGES, value);
}

export function isDeclaredLanguage(value: unknown): value is DeclaredLanguage {
  return value === NEUTRAL || isLanguage(value);
}

export function languageOfName(name: string): Language | undefined {
  const last = name.split('/').pop() ?? '';
  return Object.keys(LANGUAGES)
    .filter(isLanguage)
    .find((language) => last.endsWith(`-${LANGUAGES[language].suffix}`));
}

export function withoutLanguageSuffix(name: string): string {
  const language = languageOfName(name);
  return language === undefined
    ? name
    : name.slice(0, -(LANGUAGES[language].suffix.length + 1));
}

export function isSourceOf(language: Language, path: string): boolean {
  return LANGUAGES[language].sources.some((extension) =>
    path.endsWith(extension)
  );
}
