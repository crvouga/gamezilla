import type { ColorTokenName, ColorTokens } from './colors-types';
import designTokens from './design-tokens.json' with { type: 'json' };
import {
  aliasPath,
  isTokenTree,
  readColor,
  resolveTokenValue,
  tokenNames,
} from './design-tokens.ts';

/**
 * `$extensions` key on a color role that aliases a primitive at a fraction
 * of its opacity: `{ "$value": "{color.coral}", "$extensions": { [ALPHA]: 0.14 } }`
 * is coral at 14%, so the wash follows the primitive when it is retuned.
 */
export const ALPHA_EXTENSION = 'app.gamezilla.alpha';

/** How a role is derived: a primitive it names, optionally at an opacity. */
export type ColorReference = {
  readonly primitive: ColorTokenName;
  readonly alpha: number | undefined;
};

function tokenAt(name: string): Readonly<Record<string, unknown>> {
  const token: unknown = (designTokens.color as Record<string, unknown>)[name];
  if (!isTokenTree(token)) throw new Error(`color ${name} is not a token`);
  return token;
}

function alphaOf(token: Readonly<Record<string, unknown>>): number | undefined {
  const extensions = token['$extensions'];
  if (!isTokenTree(extensions)) return undefined;
  const alpha = extensions[ALPHA_EXTENSION];
  return typeof alpha === 'number' ? alpha : undefined;
}

/** `#rrggbb` (or `#rrggbbaa`) multiplied by `alpha`. */
function withAlpha(hex: string, alpha: number): string {
  const base = hex.slice(0, 7);
  const own = hex.length === 9 ? Number.parseInt(hex.slice(7), 16) / 255 : 1;
  const byte = Math.round(own * alpha * 255)
    .toString(16)
    .padStart(2, '0');
  return byte === 'ff' ? base : `${base}${byte}`;
}

const NAMES = tokenNames(designTokens.color) as ColorTokenName[];

/** Roles that alias a primitive, keyed by role. Primitives are absent. */
export const COLOR_REFERENCES: Readonly<
  Partial<Record<ColorTokenName, ColorReference>>
> = Object.fromEntries(
  NAMES.flatMap((name) => {
    const token = tokenAt(name);
    const target = aliasPath(token['$value'])?.split('.').at(-1);
    if (target === undefined) return [];
    return [
      [
        name,
        { primitive: target as ColorTokenName, alpha: alphaOf(token) },
      ] as const,
    ];
  })
);

/**
 * Application colors and board-scoped game palettes, projected from
 * design-tokens.json with every alias resolved. Retune that source, then
 * run `bun tokens:generate`. Palette contrast tests hold text/fill pairs to
 * WCAG AA.
 */
export const COLOR_PALETTE: ColorTokens = Object.fromEntries(
  NAMES.map((name) => {
    const token = tokenAt(name);
    const hex = readColor(resolveTokenValue(designTokens, token['$value']));
    const alpha = alphaOf(token);
    return [name, alpha === undefined ? hex : withAlpha(hex, alpha)];
  })
) as ColorTokens;
