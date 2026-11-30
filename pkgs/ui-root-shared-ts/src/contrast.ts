import {
  contrastRatio as contrastRatioUnit,
  relativeLuminance as relativeLuminanceUnit,
} from '@pkgs/colors-shared-ts/luminance';
import type { Rgba } from '@pkgs/colors-shared-ts/types';
import { clamp01, rgba } from '@pkgs/colors-shared-ts/types';

import type { CssRgb8 } from './css-color';
import { parseCssColor, rgb8ToRgba, rgbaToRgb8 } from './css-color';

export type OnColorSet = {
  fg: string;
  fgMuted: string;
  icon: string;
};

export const ON_DARK: OnColorSet = {
  fg: 'hsla(0, 0%, 100%, 1)',
  fgMuted: 'hsla(0, 0%, 100%, 0.76)',
  icon: 'hsla(0, 0%, 100%, 0.92)',
};

export const ON_LIGHT: OnColorSet = {
  fg: 'hsla(0, 0%, 4%, 1)',
  fgMuted: 'hsla(0, 0%, 4%, 0.64)',
  icon: 'hsla(0, 0%, 4%, 0.82)',
};

export function parseColor(input: string): CssRgb8 | null {
  const c = parseCssColor(input);
  if (!c) return null;
  return rgbaToRgb8(c);
}

export function relativeLuminance(rgb: CssRgb8): number {
  return relativeLuminanceUnit(rgb8ToRgba(rgb));
}

export function contrastRatio(a: CssRgb8, b: CssRgb8): number {
  return contrastRatioUnit(rgb8ToRgba(a), rgb8ToRgba(b));
}

export type BestOnColorOptions = {
  light?: OnColorSet;
  dark?: OnColorSet;
  backdrop?: string;
};

export function compositeOver(fg: Rgba, backdrop: Rgba): Rgba {
  const fgA = clamp01(fg.a);
  const bgA = clamp01(backdrop.a);
  const outA = fgA + bgA * (1 - fgA);
  if (outA === 0) return rgba(0, 0, 0, 0);
  const inv = 1 - fgA;
  return rgba(
    (fg.r * fgA + backdrop.r * bgA * inv) / outA,
    (fg.g * fgA + backdrop.g * bgA * inv) / outA,
    (fg.b * fgA + backdrop.b * bgA * inv) / outA,
    outA
  );
}

function effectiveBackgroundRgb(
  background: string,
  backdrop?: string
): CssRgb8 | null {
  const fg = parseCssColor(background);
  if (!fg) return null;
  if (backdrop !== undefined && fg.a < 1) {
    const bg = parseCssColor(backdrop);
    if (bg) return rgbaToRgb8(compositeOver(fg, bg));
  }
  return rgbaToRgb8(fg);
}

export function bestOnColor(
  background: string,
  options?: BestOnColorOptions
): OnColorSet {
  const onDark = options?.dark ?? ON_DARK;
  const onLight = options?.light ?? ON_LIGHT;
  const bg = effectiveBackgroundRgb(background, options?.backdrop);
  if (!bg) return onDark;
  const whiteRgb = parseColor(onDark.fg);
  const blackRgb = parseColor(onLight.fg);
  if (!whiteRgb || !blackRgb) return onDark;
  const whiteContrast = contrastRatio(whiteRgb, bg);
  const blackContrast = contrastRatio(blackRgb, bg);
  return whiteContrast >= blackContrast ? onDark : onLight;
}
