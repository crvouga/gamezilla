import { describe, expect, test } from 'bun:test';
import { COLOR_PALETTES } from '@pkgs/ui-root-shared-ts/color-palette';
import type {
  ColorScheme,
  ColorTokenName,
  ColorTokens,
} from '@pkgs/ui-root-shared-ts/colors-types';
import {
  compositeOver,
  contrastRatio,
  parseColor,
  relativeLuminance,
} from '@pkgs/ui-root-shared-ts/contrast';
import { parseCssColor, rgbaToRgb8 } from '@pkgs/ui-root-shared-ts/css-color';
import {
  COLOR_TOKEN_NAMES,
  colorVar,
  materialVariables,
} from '@pkgs/ui-root-shared-ts/document-palette';

const SCHEMES: readonly ColorScheme[] = ['dark', 'light'];
const TEXT = 4.5;
const GLYPH = 3;

type Pair = readonly [fg: ColorTokenName, bg: ColorTokenName, minimum: number];

const PLAYERS = [
  'player1',
  'player2',
  'player3',
  'player4',
  'player5',
  'player6',
  'player7',
  'player8',
] as const satisfies readonly ColorTokenName[];

const PLAYER_LIGHTNESS_STEP = 4.5;

const PAIRS: readonly Pair[] = [
  ...(
    [
      'pathRed',
      'pathOrange',
      'pathYellow',
      'pathGreen',
      'pathBlue',
      'pathPurple',
    ] as const
  ).map((fg): Pair => [fg, 'gameNumberlinkCanvas', GLYPH]),
  ...PLAYERS.flatMap((fg): Pair[] => [
    [fg, 'background', GLYPH],
    [fg, 'surface', GLYPH],
    [fg, 'boardCell', GLYPH],
  ]),
  ...(
    [
      'background',
      'surface',
      'surfaceMuted',
      'surfaceElevated',
      'surfaceOverlay',
    ] as const
  ).flatMap((bg): Pair[] => [
    ['text', bg, TEXT],
    ['textSecondary', bg, TEXT],
    ['tint', bg, TEXT],
    ['destructive', bg, TEXT],
    ['success', bg, TEXT],
    ['warning', bg, TEXT],
    ['info', bg, TEXT],
    ['icon', bg, GLYPH],
    ['outline', bg, GLYPH],
    ['focusRing', bg, GLYPH],
    ['primaryStrong', bg, GLYPH],
  ]),
  ['onLive', 'live', TEXT],
  ['reward', 'rewardSurface', TEXT],
  ['onAmber', 'reward', TEXT],
  ['reward', 'surfaceElevated', TEXT],
  ['onPrimarySoft', 'tintSubtle', TEXT],
  ['text', 'tintSubtle', TEXT],
  ['boardCardInk', 'boardCardFace', TEXT],
  ['boardCardInkRed', 'boardCardFace', TEXT],
  ['onPrimary', 'tintActive', TEXT],
  ['onPrimary', 'toggleOff', GLYPH],
  ['onPrimary', 'toggleOn', GLYPH],
  ['onDestructive', 'destructiveActive', TEXT],
  ['onSuccess', 'success', TEXT],
  ['onWarning', 'warning', TEXT],
  ['onInfo', 'info', TEXT],
  ['tint', 'tintSubtle', TEXT],
  ['destructive', 'destructiveSurface', TEXT],
  ['success', 'successSurface', TEXT],
  ['warning', 'warningSurface', TEXT],
  ['info', 'infoSurface', TEXT],
  ['textSecondary', 'disabled', GLYPH],
  ['onPrimarySoft', 'well', TEXT],
  ['primaryGlow', 'well', TEXT],
  ['mint', 'well', GLYPH],
];

type Seat = (typeof PLAYERS)[number];

function ratio(colors: ColorTokens, fg: ColorTokenName, bg: ColorTokenName) {
  const canvas = parseCssColor(colors.background);
  const back = parseCssColor(colors[bg]);
  const front = parseColor(colors[fg]);
  if (canvas === null || back === null || front === null) {
    throw new Error(`unparseable ${fg} on ${bg}`);
  }
  return contrastRatio(front, rgbaToRgb8(compositeOver(back, canvas)));
}

function lightness(color: string): number {
  const rgb = parseColor(color);
  if (rgb === null) throw new Error(`unparseable ${color}`);
  const y = relativeLuminance(rgb);
  const f = y > 216 / 24389 ? Math.cbrt(y) : ((24389 / 27) * y + 16) / 116;
  return 116 * f - 16;
}

function clashesWithLaterSeats(
  colors: ColorTokens,
  a: Seat,
  later: readonly Seat[]
): string[] {
  return later.flatMap((b) => {
    const step = Math.abs(lightness(colors[a]) - lightness(colors[b]));
    return step >= PLAYER_LIGHTNESS_STEP
      ? []
      : [`${a} and ${b}: L* ${step.toFixed(1)} apart`];
  });
}

describe('player colors', () => {
  for (const scheme of SCHEMES) {
    test(`${scheme}: every two seats differ in lightness`, () => {
      const colors = COLOR_PALETTES[scheme];
      const close = PLAYERS.flatMap((a, i) =>
        clashesWithLaterSeats(colors, a, PLAYERS.slice(i + 1))
      );
      expect(close).toEqual([]);
    });
  }
});

function faceColors(
  colors: ColorTokens,
  finish:
    | 'action-primary'
    | 'action-amber'
    | 'action-danger'
    | 'action-success'
    | 'slot'
    | 'piece'
    | 'surface'
    | 'raised',
  substrate: ColorTokenName
) {
  const recipe = new Map<string, string>(materialVariables()).get(
    `--ui-finish-${finish}`
  );
  const base = parseCssColor(colors[substrate]);
  if (!recipe || !base)
    throw new Error(`Invalid material: ${finish} on ${substrate}`);
  let samples = [base];
  for (const layer of recipe
    .split(/, (?=(?:linear|radial)-gradient\()/)
    .reverse()) {
    const beneath = samples;
    samples = [...beneath];
    for (const role of COLOR_TOKEN_NAMES.filter((name) =>
      layer.includes(colorVar(name))
    )) {
      const overlay = parseCssColor(colors[role]);
      if (!overlay) throw new Error(`Invalid material color: ${role}`);
      samples.push(...beneath.map((color) => compositeOver(overlay, color)));
    }
  }
  return samples.map(rgbaToRgb8);
}

describe('palette contrast', () => {
  for (const scheme of SCHEMES) {
    test(`${scheme}: every endpoint of a filled control holds AA`, () => {
      const colors = COLOR_PALETTES[scheme];
      for (const [label, finish, substrate] of [
        ['onPrimary', 'action-primary', 'tintActive'],
        ['onAmber', 'action-amber', 'amber'],
        ['text', 'raised', 'surfaceElevated'],
        ['onDestructive', 'action-danger', 'destructiveActive'],
        ['onSuccess', 'action-success', 'success'],
      ] as const) {
        const ink = parseColor(colors[label]);
        if (!ink) throw new Error(`Invalid label: ${label}`);
        for (const face of faceColors(colors, finish, substrate)) {
          expect(
            contrastRatio(ink, face),
            `${scheme} ${label} on ${substrate}`
          ).toBeGreaterThanOrEqual(TEXT);
        }
      }
    });

    test(`${scheme}: a solid tag keeps its label readable on the finish it is molded in`, () => {
      const colors = COLOR_PALETTES[scheme];
      for (const [label, finish, substrate] of [
        ['onPrimary', 'action-primary', 'tintActive'],
        ['onSuccess', 'action-success', 'success'],
        ['onDestructive', 'action-danger', 'destructiveActive'],
        ['onDestructive', 'action-danger', 'destructive'],
        ['onWarning', 'action-amber', 'warning'],
        ['onAmber', 'action-amber', 'reward'],
        ['onInfo', 'piece', 'info'],
        ['background', 'piece', 'text'],
      ] as const) {
        const ink = parseColor(colors[label]);
        if (!ink) throw new Error(`Invalid label: ${label}`);
        for (const face of faceColors(colors, finish, substrate)) {
          expect(
            contrastRatio(ink, face),
            `${scheme} ${label} on ${finish} over ${substrate}`
          ).toBeGreaterThanOrEqual(TEXT);
        }
      }
    });
  }
});

describe('palette contrast', () => {
  for (const scheme of SCHEMES) {
    test(`${scheme}: labels remain readable across lit panels, sheets and overlays`, () => {
      const colors = COLOR_PALETTES[scheme];
      const ink = parseColor(colors.textSecondary);
      if (!ink) throw new Error('Invalid secondary ink');
      for (const base of [
        'surface',
        'surfaceElevated',
        'surfaceOverlay',
      ] as const) {
        for (const face of [
          ...faceColors(colors, 'surface', base),
          ...faceColors(colors, 'raised', base),
        ]) {
          expect(
            contrastRatio(ink, face),
            `${scheme} ${base}`
          ).toBeGreaterThanOrEqual(TEXT);
        }
      }
    });

    test(`${scheme}: the switch thumb remains distinct from the well in either state`, () => {
      const colors = COLOR_PALETTES[scheme];
      for (const thumb of faceColors(colors, 'piece', 'onPrimary')) {
        for (const track of ['toggleOn', 'toggleOff'] as const) {
          for (const surface of faceColors(colors, 'slot', track)) {
            expect(
              contrastRatio(thumb, surface),
              `${scheme} ${track}`
            ).toBeGreaterThanOrEqual(GLYPH);
          }
        }
      }
    });

    test(`${scheme}: every text and glyph pair meets WCAG AA`, () => {
      const colors = COLOR_PALETTES[scheme];
      const failures = PAIRS.flatMap(([fg, bg, minimum]) => {
        const value = ratio(colors, fg, bg);
        return value >= minimum
          ? []
          : [`${scheme} ${fg} on ${bg}: ${value.toFixed(2)} < ${minimum}`];
      });
      expect(failures).toEqual([]);
    });
  }
});

const CHROME = [
  'background',
  'surface',
  'surfaceMuted',
  'surfaceElevated',
  'surfaceOverlay',
  'text',
] as const satisfies readonly ColorTokenName[];

const CHROME_CHROMA = 12;

const ACCENT = [
  'tint',
  'tintHover',
  'tintActive',
  'primaryStrong',
  'focusRing',
] as const satisfies readonly ColorTokenName[];

const ACCENT_HUE_SPAN = 12;

function chroma(color: string): number {
  const rgb = parseColor(color);
  if (rgb === null) throw new Error(`unparseable ${color}`);
  return Math.max(rgb.r, rgb.g, rgb.b) - Math.min(rgb.r, rgb.g, rgb.b);
}

function hue(color: string): number {
  const rgb = parseColor(color);
  if (rgb === null) throw new Error(`unparseable ${color}`);
  const { r, g, b } = rgb;
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  if (d === 0) return Number.NaN;
  const h =
    max === r
      ? ((g - b) / d) % 6
      : max === g
        ? (b - r) / d + 2
        : (r - g) / d + 4;
  return (h * 60 + 360) % 360;
}

describe('application palette', () => {
  for (const scheme of SCHEMES) {
    test(`${scheme}: chrome is neutral, stepping up in light toward the viewer`, () => {
      const colors = COLOR_PALETTES[scheme];
      for (const name of CHROME) {
        expect(chroma(colors[name]), name).toBeLessThanOrEqual(CHROME_CHROMA);
      }
      const cards = ['surfaceMuted', 'background', 'surface'] as const;
      const stack =
        scheme === 'dark'
          ? ([...cards, 'surfaceElevated', 'surfaceOverlay'] as const)
          : cards;
      const steps = stack.map((name) => lightness(colors[name]));
      expect(steps).toEqual([...steps].sort((a, b) => a - b));
    });

    test(`${scheme}: chrome has exactly one accent hue`, () => {
      const colors = COLOR_PALETTES[scheme];
      const hues = ACCENT.map((name) => hue(colors[name]));
      expect(hues.every(Number.isFinite)).toBe(true);
      expect(Math.max(...hues) - Math.min(...hues)).toBeLessThanOrEqual(
        ACCENT_HUE_SPAN
      );
    });
  }
});

const YELLOW_ORANGE_STEP = 8;

describe('path colors', () => {
  for (const scheme of SCHEMES) {
    // regression: numberlink-light-yellow-olive
    test(`${scheme}: yellow reads lighter than orange, not as olive`, () => {
      const colors = COLOR_PALETTES[scheme];
      const step = lightness(colors.pathYellow) - lightness(colors.pathOrange);
      expect(step).toBeGreaterThanOrEqual(YELLOW_ORANGE_STEP);
      expect(
        ratio(colors, 'pathYellow', 'gameNumberlinkCanvas')
      ).toBeGreaterThanOrEqual(GLYPH);
    });
  }
});
