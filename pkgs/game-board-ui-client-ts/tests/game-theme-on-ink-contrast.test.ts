import { expect, test } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { COLOR_PALETTES } from '@pkgs/ui-root-shared-ts/color-palette';
import type { ColorScheme } from '@pkgs/ui-root-shared-ts/colors-types';
import { renderTokensCss } from '@pkgs/ui-root-shared-ts/css-vars';

const src = join(import.meta.dir, '../src');

const camel = (token: string) =>
  token.replace(/-([a-z])/g, (_, letter: string) => letter.toUpperCase());

function tokenHex(scheme: ColorScheme, token: string): string {
  const value: unknown = Reflect.get(COLOR_PALETTES[scheme], camel(token));
  return typeof value === 'string' ? value.slice(0, 7) : '';
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((at) => {
    const c = Number.parseInt(hex.slice(at, at + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * (r ?? 0) + 0.7152 * (g ?? 0) + 0.0722 * (b ?? 0);
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return ((hi ?? 0) + 0.05) / ((lo ?? 0) + 0.05);
}

const PAIRS = {
  'tint-active': 'on-primary',
  success: 'on-success',
} as const;

type BoardTheme = { at: string; tokens: Map<string, string> };

function themesInSheet(file: string, sheet: string): BoardTheme[] {
  const themes: BoardTheme[] = [];
  for (const [, selector, body] of sheet.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const tokens = new Map(
      [
        ...(body ?? '').matchAll(
          /--ui-color-([a-z-]+): var\(--ui-color-([a-z-]+)\);/g
        ),
      ].map((match) => [match[1] ?? '', match[2] ?? ''])
    );
    const fills = Object.keys(PAIRS).filter((fill) =>
      tokens.get(fill)?.startsWith('game-')
    );
    if (fills.length > 0)
      themes.push({ at: `${file} ${selector?.trim()}`, tokens });
  }
  return themes;
}

function themesInDir(dir: string): BoardTheme[] {
  return readdirSync(dir)
    .filter((file) => file.endsWith('.css'))
    .flatMap((file) =>
      themesInSheet(file, readFileSync(join(dir, file), 'utf8'))
    );
}

function boardThemes(): BoardTheme[] {
  return [
    ...themesInSheet('tokens.css', renderTokensCss()),
    ...readdirSync(src, { withFileTypes: true })
      .filter((slice) => slice.isDirectory())
      .flatMap((slice) => themesInDir(join(src, slice.name))),
  ];
}

function illegiblePairsForTheme(
  scheme: ColorScheme,
  { at, tokens }: BoardTheme
): string[] {
  const illegible: string[] = [];
  for (const [fill, ink] of Object.entries(PAIRS)) {
    const fillToken = tokens.get(fill);
    if (fillToken?.startsWith('game-') !== true) continue;
    const inkToken = tokens.get(ink) ?? ink;
    const ratio = contrast(
      tokenHex(scheme, fillToken),
      tokenHex(scheme, inkToken)
    );
    if (ratio < 4.5)
      illegible.push(
        `${scheme} ${at}: ${inkToken} on ${fillToken} is ${ratio.toFixed(2)}:1`
      );
  }
  return illegible;
}

// regression: game-theme-white-on-light-accent
test('every fill a game board repaints keeps its on-color legible on it', () => {
  const themes = boardThemes();
  expect(themes.length).toBeGreaterThanOrEqual(9);
  const illegible = (['dark', 'light'] as const).flatMap((scheme) =>
    themes.flatMap((theme) => illegiblePairsForTheme(scheme, theme))
  );
  expect(illegible).toEqual([]);
});
