import { expect, test } from 'bun:test';
import {
  COLOR_PALETTES,
  type ColorScheme,
  isColorTokenName,
} from '@pkgs/ui-root-shared-ts/color-palette';
import {
  compositeOver,
  contrastRatio,
  parseColor,
  relativeLuminance,
} from '@pkgs/ui-root-shared-ts/contrast';

import { parseCssColor, rgbaToRgb8 } from '@pkgs/ui-root-shared-ts/css-color';

const GAMES = [
  'ConnectFour',
  'Battleship',
  'Quoridor',
  'Sokoban',
  'Numberlink',
  'WordTiles',
  'Hearts',
  'Pong',
  'LightCycles',
] as const;

const SCHEMES: readonly ColorScheme[] = ['dark', 'light'];

function assertGameCanvasReadable(
  scheme: ColorScheme,
  game: (typeof GAMES)[number]
): string {
  const palette = COLOR_PALETTES[scheme];
  const canvas = palette[`game${game}Canvas`];
  for (const [role, minimum] of [
    ['Ink', 4.5],
    ['Muted', 4.5],
    ['Accent', 3],
  ] as const) {
    const name = `game${game}${role}`;
    if (!isColorTokenName(name)) {
      throw new Error(`Invalid palette name: ${name}`);
    }
    const foreground = parseColor(palette[name]);
    const background = parseColor(canvas);
    if (!foreground || !background) throw new Error(`Invalid palette: ${game}`);
    expect(
      contrastRatio(foreground, background),
      `${scheme} ${game}: ${role}`
    ).toBeGreaterThanOrEqual(minimum);
  }
  return canvas;
}

test(`game canvases are distinct and their labels remain readable in both schemes`, () => {
  for (const scheme of SCHEMES) {
    const canvases = new Set(
      GAMES.map((game) => assertGameCanvasReadable(scheme, game))
    );
    expect(canvases.size).toBe(GAMES.length);
  }
});

test('Hearts focus ring and card markings hold contrast in both schemes', () => {
  for (const scheme of SCHEMES) {
    const palette = COLOR_PALETTES[scheme];
    const ring = parseColor(palette.gameHeartsAccent);
    const canvas = parseColor(palette.gameHeartsCanvas);
    const surface = parseColor(palette.gameHeartsSurface);
    const face = parseColor(palette.boardCardFace);
    const cardInk = parseColor(palette.boardCardInk);
    const cardRed = parseColor(palette.boardCardInkRed);
    if (!ring || !canvas || !surface || !face || !cardInk || !cardRed) {
      throw new Error('Invalid Hearts or card palette');
    }
    expect(
      contrastRatio(ring, canvas),
      `${scheme} Hearts accent on canvas`
    ).toBeGreaterThanOrEqual(3);
    expect(
      contrastRatio(ring, surface),
      `${scheme} Hearts accent on surface`
    ).toBeGreaterThanOrEqual(3);
    expect(
      contrastRatio(cardInk, face),
      `${scheme} card ink on face`
    ).toBeGreaterThanOrEqual(4.5);
    expect(
      contrastRatio(cardRed, face),
      `${scheme} card red on face`
    ).toBeGreaterThanOrEqual(4.5);
  }
});

function assertGamePieceContrast(scheme: ColorScheme): void {
  const palette = COLOR_PALETTES[scheme];
  for (const [ink, base] of [
    ['gameConnectFourOnOne', 'gameConnectFourOne'],
    ['gameConnectFourOnTwo', 'gameConnectFourTwo'],
    ['gameConnectFourInk', 'gameConnectFourCanvas'],
    ['boardCardInk', 'boardCardFace'],
    ['gameBattleshipMuted', 'gameBattleshipCanvas'],
  ] as const) {
    const foreground = parseColor(palette[ink]);
    const substrate = parseCssColor(palette[base]);
    if (!foreground || !substrate) throw new Error(`Invalid ${ink} on ${base}`);
    for (const end of ['sheen', 'shadowInner'] as const) {
      const light = parseCssColor(palette[end]);
      if (!light) throw new Error(`Invalid material color: ${end}`);
      const face = rgbaToRgb8(compositeOver(light, substrate));
      expect(
        contrastRatio(foreground, face),
        `${scheme} ${ink} on ${base} at ${end}`
      ).toBeGreaterThanOrEqual(4.5);
    }
  }
}

test('neutral highlights and shade preserve the marks on game pieces and slots', () => {
  assertGamePieceContrast('dark');
  assertGamePieceContrast('light');
});

test('Connect Four light theme keeps a darker blue board distinct from dark theme', () => {
  const lightCanvas = parseColor(COLOR_PALETTES.light.gameConnectFourCanvas);
  const lightSurface = parseColor(COLOR_PALETTES.light.gameConnectFourSurface);
  const lightInk = parseColor(COLOR_PALETTES.light.gameConnectFourInk);
  if (!lightCanvas || !lightSurface || !lightInk) {
    throw new Error('Invalid Connect Four light palette');
  }
  expect(COLOR_PALETTES.light.gameConnectFourCanvas).not.toBe(
    COLOR_PALETTES.dark.gameConnectFourCanvas
  );
  expect(relativeLuminance(lightCanvas)).toBeLessThan(0.15);
  expect(relativeLuminance(lightSurface)).toBeLessThan(0.2);
  expect(contrastRatio(lightInk, lightSurface)).toBeGreaterThanOrEqual(7);
});
