import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { COLOR_PALETTES } from '@pkgs/ui-root-shared-ts/color-palette';
import type { ColorScheme } from '@pkgs/ui-root-shared-ts/colors-types';
import { renderTokensCss } from '@pkgs/ui-root-shared-ts/css-vars';

const repo = join(import.meta.dir, '../../..');
const read = (path: string) => readFileSync(join(repo, path), 'utf8');

function tokenHex(scheme: ColorScheme, name: string): string {
  const value: unknown = Reflect.get(COLOR_PALETTES[scheme], name);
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

// regression: sokoban-focus-ring-faint-on-light-page
test('the focused board ring reads against the page and the board edge', () => {
  for (const scheme of ['dark', 'light'] as const) {
    const ring = tokenHex(scheme, 'gameSokobanFocus');
    expect(
      contrast(ring, tokenHex(scheme, 'background'))
    ).toBeGreaterThanOrEqual(3);
    expect(
      contrast(ring, tokenHex(scheme, 'gameSokobanCanvas'))
    ).toBeGreaterThanOrEqual(3);
  }
  expect(tokenHex('dark', 'gameSokobanFocus')).toBe('#ffc94d');
  expect(tokenHex('light', 'gameSokobanFocus')).toBe('#8a5200');
  const sokobanSurface =
    renderTokensCss()
      .split('[data-game-surface="sokoban"] {')[1]
      ?.split('}')[0] ?? '';
  expect(sokobanSurface).toContain(
    '--ui-color-focus-ring: var(--ui-color-game-sokoban-focus);'
  );
  expect(
    read('pkgs/game-board-ui-client-ts/src/tile-board/index.tsx')
  ).toContain('data-game-surface="sokoban"');
  const cellGrid = read(
    'pkgs/game-board-ui-client-ts/src/cell-grid-board/index.tsx'
  );
  expect(cellGrid).toContain("'sokoban'");
  expect(cellGrid).toContain('data-game-surface');
});
