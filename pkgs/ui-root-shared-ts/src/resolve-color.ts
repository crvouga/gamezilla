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

export function resolveColor(
  value: string | undefined,
  colors: ColorTokens
): string | undefined {
  if (!value) return undefined;
  const aliased =
    value in COLOR_ALIASES
      ? COLOR_ALIASES[value as keyof typeof COLOR_ALIASES]
      : value;
  if (aliased in colors) return colors[aliased as ColorTokenName];
  if (CSS_COLOR_KEYWORDS.has(aliased.toLowerCase())) return aliased;
  if (!TOKEN_LIKE.test(aliased)) return aliased;
  return undefined;
}
