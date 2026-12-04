import type { ColorTokenName, ColorTokens } from './colors-types';
import designTokens from './design-tokens.json' with { type: 'json' };
import {
  aliasPath,
  isTokenTree,
  readColor,
  resolveTokenValue,
  tokenNames,
} from './design-tokens.ts';
import { recordOf } from './record-of.ts';

export const ALPHA_EXTENSION = 'ui.alpha';

export type ColorReference = {
  readonly primitive: ColorTokenName;
  readonly alpha: number | undefined;
};

const colorGroup: Readonly<Record<string, unknown>> = designTokens.color;

function tokenAt(name: string): Readonly<Record<string, unknown>> {
  const token: unknown = colorGroup[name];
  if (!isTokenTree(token)) throw new Error(`color ${name} is not a token`);
  return token;
}

function alphaOf(token: Readonly<Record<string, unknown>>): number | undefined {
  const extensions = token['$extensions'];
  if (!isTokenTree(extensions)) return undefined;
  const alpha = extensions[ALPHA_EXTENSION];
  return typeof alpha === 'number' ? alpha : undefined;
}

function withAlpha(hex: string, alpha: number): string {
  const base = hex.slice(0, 7);
  const own = hex.length === 9 ? Number.parseInt(hex.slice(7), 16) / 255 : 1;
  const byte = Math.round(own * alpha * 255)
    .toString(16)
    .padStart(2, '0');
  return byte === 'ff' ? base : `${base}${byte}`;
}

const NAMES = tokenNames(designTokens.color);

export function isColorTokenName(name: string): name is ColorTokenName {
  return NAMES.some((known) => known === name);
}

export const COLOR_REFERENCES: Readonly<
  Partial<Record<ColorTokenName, ColorReference>>
> = Object.fromEntries(
  NAMES.flatMap((name) => {
    const token = tokenAt(name);
    const target = aliasPath(token['$value'])?.split('.').at(-1);
    if (target === undefined) return [];
    return [[name, { primitive: target, alpha: alphaOf(token) }] as const];
  })
);

export const COLOR_PALETTE: ColorTokens = recordOf(NAMES, (name) => {
  const token = tokenAt(name);
  const hex = readColor(resolveTokenValue(designTokens, token['$value']));
  const alpha = alphaOf(token);
  return alpha === undefined ? hex : withAlpha(hex, alpha);
});
