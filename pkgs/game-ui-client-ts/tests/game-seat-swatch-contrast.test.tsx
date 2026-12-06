import { afterEach, expect, test } from 'bun:test';
import {
  type GameSeatColor,
  GameSeatSwatch,
} from '@pkgs/game-ui-client-ts/game-seat-swatch';
import { COLOR_PALETTES } from '@pkgs/ui-root-shared-ts/color-palette';
import type { ColorScheme } from '@pkgs/ui-root-shared-ts/colors-types';
import { cleanup, render } from '@solidjs/testing-library';

afterEach(cleanup);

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

function tokenOf(utility: string, prefix: string): string {
  return utility
    .slice(prefix.length)
    .replace(/-([a-z0-9])/g, (_, next: string) => next.toUpperCase());
}

const COLORS: readonly GameSeatColor[] = [
  'disc-one',
  'disc-two',
  'trail-one',
  'trail-two',
  'trail-three',
  'trail-four',
  'player1',
  'player2',
  'player3',
  'player4',
  'player5',
  'player6',
  'player7',
  'player8',
];

const CARDS = ['surface', 'surfaceMuted', 'background'] as const;

// regression: seat-swatch-light-paint-vanishes-on-card
test('every painted seat swatch stands out from every card at 3:1 or more', () => {
  for (const color of COLORS) {
    const view = render(() => <GameSeatSwatch look={{ color, mark: 'V' }} />);
    const swatch = view.container.querySelector(
      '[data-component="GameSeatSwatch"]'
    );
    const classes = [...(swatch?.classList ?? [])];
    const paint = classes.find((name) => name.startsWith('bg-')) ?? '';
    const ring = classes.find(
      (name) => name.startsWith('border-') && name !== 'border'
    );
    expect(ring).toBe('border-outline');
    for (const scheme of ['dark', 'light'] as const) {
      const hex = (name: string) => tokenHex(scheme, name);
      for (const card of CARDS) {
        const best = Math.max(
          contrast(hex(tokenOf(paint, 'bg-')), hex(card)),
          contrast(hex(tokenOf(ring ?? '', 'border-')), hex(card))
        );
        expect(best).toBeGreaterThanOrEqual(3);
      }
    }
    view.unmount();
  }
});
