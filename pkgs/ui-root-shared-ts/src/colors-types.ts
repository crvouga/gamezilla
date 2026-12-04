import type { TokenName } from './design-tokens';
import type { color } from './design-tokens.json';

export type ColorScheme = 'dark' | 'light';
export type ThemePreference = ColorScheme | 'system';

export type ColorTokenName = TokenName<typeof color>;
export type ColorTokens = Readonly<Record<ColorTokenName, string>>;
