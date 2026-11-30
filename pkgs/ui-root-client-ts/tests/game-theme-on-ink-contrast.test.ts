import { expect, test } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { COLOR_PALETTE } from '@pkgs/ui-root-shared-ts/color-palette';

const src = join(import.meta.dir, '../src');

/** `game-hearts-accent` → `gameHeartsAccent`, `on-primary` → `onPrimary`. */
const camel = (token: string) =>
  token.replace(/-([a-z])/g, (_, letter: string) => letter.toUpperCase());

/** A palette color as opaque `#rrggbb`, every alias resolved. */
function tokenHex(token: string): string {
  return (
    (COLOR_PALETTE as Readonly<Record<string, string>>)[camel(token)]?.slice(
      0,
      7
    ) ?? ''
  );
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

/**
 * The fills a key, a count or a chosen mark paints solid with its paired
 * on-color ink: a board that repaints the fill repaints its ink too.
 */
const PAIRS = {
  'tint-active': 'on-primary',
  success: 'on-success',
} as const;

/** Every rule in a design-system stylesheet that repaints a fill with a game color. */
function boardThemes(): { at: string; tokens: Map<string, string> }[] {
  const themes: { at: string; tokens: Map<string, string> }[] = [];
  for (const slice of readdirSync(src, { withFileTypes: true })) {
    if (!slice.isDirectory()) continue;
    const dir = join(src, slice.name);
    for (const file of readdirSync(dir)) {
      if (!file.endsWith('.css')) continue;
      const sheet = readFileSync(join(dir, file), 'utf8');
      for (const [, selector, body] of sheet.matchAll(
        /([^{}]+)\{([^{}]*)\}/g
      )) {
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
    }
  }
  return themes;
}

// regression: game-theme-white-on-light-accent
test('every fill a game board repaints keeps its on-color legible on it', () => {
  const themes = boardThemes();
  expect(themes.length).toBeGreaterThanOrEqual(9);
  const illegible: string[] = [];
  for (const { at, tokens } of themes) {
    for (const [fill, ink] of Object.entries(PAIRS)) {
      const fillToken = tokens.get(fill);
      if (fillToken?.startsWith('game-') !== true) continue;
      const inkToken = tokens.get(ink) ?? ink;
      const ratio = contrast(tokenHex(fillToken), tokenHex(inkToken));
      if (ratio < 4.5)
        illegible.push(
          `${at}: ${inkToken} on ${fillToken} is ${ratio.toFixed(2)}:1`
        );
    }
  }
  expect(illegible).toEqual([]);
});
