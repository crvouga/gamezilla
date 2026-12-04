import { isColorTokenName } from './color-palette';
import type { ColorTokenName, ColorTokens } from './colors-types';

const COLOR_ALIASES = {
  danger: 'destructive',
  error: 'destructive',
  primary: 'tint',
} as const satisfies Record<string, ColorTokenName>;

const CSS_COLOR_KEYWORDS = new Set([
  'transparent',
  'inherit',
  'currentcolor',
  'initial',
  'unset',
  'revert',
  'revert-layer',
]);

const TOKEN_LIKE = /^[a-zA-Z][\w-]*$/;

function isColorAlias(value: string): value is keyof typeof COLOR_ALIASES {
  return Object.hasOwn(COLOR_ALIASES, value);
}

function aliasOf(value: string): string {
  return isColorAlias(value) ? COLOR_ALIASES[value] : value;
}

function tokenColorOf(name: string, colors: ColorTokens): string | undefined {
  if (!isColorTokenName(name) || !Object.hasOwn(colors, name)) return undefined;
  return colors[name];
}

export function resolveColor(
  value: string | undefined,
  colors: ColorTokens
): string | undefined {
  if (!value) return undefined;
  const aliased = aliasOf(value);
  const tokenColor = tokenColorOf(aliased, colors);
  if (tokenColor !== undefined) return tokenColor;
  if (CSS_COLOR_KEYWORDS.has(aliased.toLowerCase())) return aliased;
  if (!TOKEN_LIKE.test(aliased)) return aliased;
  return undefined;
}
