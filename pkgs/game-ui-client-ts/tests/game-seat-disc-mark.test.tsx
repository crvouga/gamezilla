import { afterEach, expect, test } from 'bun:test';
import { COLOR_PALETTES } from '@pkgs/ui-root-shared-ts/color-palette';
import type { ColorScheme } from '@pkgs/ui-root-shared-ts/colors-types';
import { cleanup, render } from '@solidjs/testing-library';
import { GameSeatSwatch } from '../src/game-seat-swatch/index';

afterEach(cleanup);

function tokenHex(scheme: ColorScheme, name: string): string {
  const value: unknown = Reflect.get(COLOR_PALETTES[scheme], name);
  return typeof value === 'string' ? value.slice(0, 7) : '';
}

function tokenOf(utility: string, prefix: 'text-' | 'bg-'): string {
  const words = utility.slice(prefix.length).split('-');
  return words
    .map((word, index) =>
      index === 0 ? word : word.charAt(0).toUpperCase() + word.slice(1)
    )
    .join('');
}

function luminance(hex: string): number {
  return [1, 3, 5]
    .map((at) => Number.parseInt(hex.slice(at, at + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
    .reduce((sum, c, i) => sum + c * ([0.2126, 0.7152, 0.0722][i] ?? 0), 0);
}

function ratio(a: string, b: string): number {
  const [high = 0, low = 0] = [luminance(a), luminance(b)].sort(
    (x, y) => y - x
  );
  return (high + 0.05) / (low + 0.05);
}

// regression: connect-four-seat-chip-mark-low-contrast
test('disc seat chips draw their mark at 3:1 or more on the chip', () => {
  for (const [color, mark] of [
    ['disc-one', '●'],
    ['disc-two', '◆'],
  ] as const) {
    const view = render(() => <GameSeatSwatch look={{ color, mark }} />);
    const chip = view.container.querySelector('[data-seat-color]');
    const glyph = chip?.querySelector('span');
    const paint = [...(chip?.classList ?? [])].find((c) =>
      c.startsWith('bg-game-')
    );
    const inks = [...(glyph?.classList ?? [])].filter((c) =>
      c.startsWith('text-game-')
    );
    expect(paint).toBeDefined();
    expect(inks).toHaveLength(1);
    for (const scheme of ['dark', 'light'] as const) {
      const chipHex = tokenHex(scheme, tokenOf(paint ?? '', 'bg-'));
      const inkHex = tokenHex(scheme, tokenOf(inks[0] ?? '', 'text-'));
      expect(ratio(inkHex, chipHex)).toBeGreaterThanOrEqual(3);
    }
    cleanup();
  }
});
