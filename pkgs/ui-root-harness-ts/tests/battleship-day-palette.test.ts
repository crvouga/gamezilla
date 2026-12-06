import { expect, test } from 'bun:test';
import { COLOR_PALETTES } from '@pkgs/ui-root-shared-ts/color-palette';
import type {
  ColorScheme,
  ColorTokenName,
} from '@pkgs/ui-root-shared-ts/colors-types';
import { contrastRatio, parseColor } from '@pkgs/ui-root-shared-ts/contrast';

function contrast(
  scheme: ColorScheme,
  a: ColorTokenName,
  b: ColorTokenName
): number {
  const palette = COLOR_PALETTES[scheme];
  const front = parseColor(palette[a]);
  const back = parseColor(palette[b]);
  if (!front || !back)
    throw new Error(`Invalid Battleship colors (${scheme}): ${a}, ${b}`);
  return contrastRatio(front, back);
}

// regression: battleship-board-dark-in-light-theme
test('ship outlines, hits, focus and coordinates remain readable', () => {
  for (const scheme of ['dark', 'light'] as const) {
    expect(
      contrast(scheme, 'gameBattleshipInk', 'gameBattleshipCanvas')
    ).toBeGreaterThan(7);
    expect(
      contrast(scheme, 'gameBattleshipOne', 'gameBattleshipCanvas')
    ).toBeGreaterThanOrEqual(4.5);
    expect(
      contrast(scheme, 'gameBattleshipAccent', 'gameBattleshipCanvas')
    ).toBeGreaterThanOrEqual(4.5);
    expect(
      contrast(scheme, 'gameBattleshipMuted', 'gameBattleshipSurface')
    ).toBeGreaterThanOrEqual(4.5);
  }
});

// regression: battleship-day-grid-washed-out
test('targets separate from the frame and its coordinates', () => {
  for (const scheme of ['dark', 'light'] as const) {
    expect(
      contrast(scheme, 'gameBattleshipCanvas', 'gameBattleshipSurface')
    ).toBeGreaterThanOrEqual(1.55);
    expect(
      contrast(scheme, 'gameBattleshipInk', 'gameBattleshipSurface')
    ).toBeGreaterThan(7);
  }
});
