import type { ColorScheme, ColorTokenName } from './colors-types';

export const THEME_PREFERENCE_STORAGE_KEY = 'ui.prefs/color-scheme';
export const THEME_PREFERENCE_VALUE_ATTR = 'ui.prefs/value';
export const DOCUMENT_THEME_ATTRIBUTE = 'data-theme';

export const DISPLAY_FONT_PRELOAD_PATTERN = /fredoka-latin-wght-normal/;

export const DOCUMENT_BACKGROUND_COLORS: Readonly<Record<ColorScheme, string>> =
  {
    dark: '#14121f',
    light: '#eae7f6',
  };

export function kebab(name: string): string {
  return name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
}

export function colorVar(name: ColorTokenName): string {
  return `var(--ui-color-${kebab(name)})`;
}
