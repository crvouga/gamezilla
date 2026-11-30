import { describe, expect, test } from 'bun:test';
import { COLOR_PALETTE } from '@pkgs/ui-root-shared-ts/color-palette';
import type { ColorTokenName } from '@pkgs/ui-root-shared-ts/colors-types';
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

/**
 * WCAG AA: body text 4.5:1; large text, borders that carry meaning, focus
 * rings and icons 3:1.
 */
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

/**
 * Seat colors must differ in lightness, not only hue, so a person who cannot
 * tell the hues apart can still tell the seats apart: every two seat colors
 * sit at least this far apart in CIELAB lightness (L*, 0–100).
 */
const PLAYER_LIGHTNESS_STEP = 4.5;

/**
 * Every foreground the design system paints, on every surface it paints it
 * on. Translucent surfaces composite over `background` first.
 */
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
  ).map((fg): Pair => [fg, 'background', GLYPH]),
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
  // The switch knob on its off and on tracks.
  ['onPrimary', 'surfaceMuted', GLYPH],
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
  // Paper bars: ink and its muted stop on every paper tone, the destructive
  // paper key's coral ink, the deep focus ring paper uses, and the live
  // pill's words and light in its dark well.
  ...(['paper', 'paperTop', 'paperShade'] as const).flatMap((bg): Pair[] => [
    ['ink', bg, TEXT],
    ['inkMuted', bg, TEXT],
    ['inkDanger', bg, TEXT],
    ['primaryDeep', bg, GLYPH],
  ]),
  ['onPrimarySoft', 'well', TEXT],
  ['primaryGlow', 'well', TEXT],
  ['mint', 'well', GLYPH],
];

function ratio(fg: ColorTokenName, bg: ColorTokenName) {
  const colors = COLOR_PALETTE;
  const canvas = parseCssColor(colors.background);
  const back = parseCssColor(colors[bg]);
  const front = parseColor(colors[fg]);
  if (canvas === null || back === null || front === null) {
    throw new Error(`unparseable ${fg} on ${bg}`);
  }
  return contrastRatio(front, rgbaToRgb8(compositeOver(back, canvas)));
}

/** CIELAB L* of an opaque color: perceived lightness, 0 (black) to 100. */
function lightness(color: string): number {
  const rgb = parseColor(color);
  if (rgb === null) throw new Error(`unparseable ${color}`);
  const y = relativeLuminance(rgb);
  const f = y > 216 / 24389 ? Math.cbrt(y) : ((24389 / 27) * y + 16) / 116;
  return 116 * f - 16;
}

describe('player colors', () => {
  test(`every two seats differ in lightness`, () => {
    const colors = COLOR_PALETTE;
    const close = PLAYERS.flatMap((a, i) =>
      PLAYERS.slice(i + 1).flatMap((b) => {
        const step = Math.abs(lightness(colors[a]) - lightness(colors[b]));
        return step >= PLAYER_LIGHTNESS_STEP
          ? []
          : [`${a} and ${b}: L* ${step.toFixed(1)} apart`];
      })
    );
    expect(close).toEqual([]);
  });
});

/** Composite the possible endpoint colors back to front, including overlapping highlights. */
function faceColors(
  finish:
    | 'action-primary'
    | 'action-amber'
    | 'action-secondary'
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
  const base = parseCssColor(COLOR_PALETTE[substrate]);
  if (!recipe || !base)
    throw new Error(`Invalid material: ${finish} on ${substrate}`);
  let colors = [base];
  for (const layer of recipe
    .split(/, (?=(?:linear|radial)-gradient\()/)
    .reverse()) {
    const beneath = colors;
    colors = [...beneath];
    for (const role of COLOR_TOKEN_NAMES.filter((name) =>
      layer.includes(colorVar(name))
    )) {
      const overlay = parseCssColor(COLOR_PALETTE[role]);
      if (!overlay) throw new Error(`Invalid material color: ${role}`);
      colors.push(...beneath.map((color) => compositeOver(overlay, color)));
    }
  }
  return colors.map(rgbaToRgb8);
}

describe('palette contrast', () => {
  test('every endpoint of a filled control holds AA', () => {
    for (const [label, finish, substrate] of [
      ['onPrimary', 'action-primary', 'tintActive'],
      ['onAmber', 'action-amber', 'amber'],
      ['text', 'action-secondary', 'surfaceElevated'],
      ['onDestructive', 'action-danger', 'destructiveActive'],
      ['onSuccess', 'action-success', 'success'],
      ['ink', 'paper-key', 'paperTop'],
    ] as const) {
      const ink = parseColor(COLOR_PALETTE[label]);
      if (!ink) throw new Error(`Invalid label: ${label}`);
      for (const face of faceColors(finish, substrate)) {
        expect(
          contrastRatio(ink, face),
          `${label} on ${substrate}`
        ).toBeGreaterThanOrEqual(TEXT);
      }
    }
  });

  test('the destructive paper key keeps AA across its coral wash', () => {
    // The face mixes coral into paper (10% at the top, 20% at the base);
    // the darker base stop is the one to hold.
    const coral = parseCssColor(COLOR_PALETTE.coral);
    const shade = parseCssColor(COLOR_PALETTE.paperShade);
    const ink = parseColor(COLOR_PALETTE.inkDanger);
    if (!coral || !shade || !ink) throw new Error('Invalid paper colors');
    const base = rgbaToRgb8(compositeOver({ ...coral, a: 0.2 }, shade));
    expect(contrastRatio(ink, base)).toBeGreaterThanOrEqual(TEXT);
  });

  test('labels remain readable across lit panels, sheets and overlays', () => {
    const ink = parseColor(COLOR_PALETTE.textSecondary);
    if (!ink) throw new Error('Invalid secondary ink');
    for (const base of [
      'surface',
      'surfaceElevated',
      'surfaceOverlay',
    ] as const) {
      for (const face of [
        ...faceColors('surface', base),
        ...faceColors('raised', base),
      ]) {
        expect(contrastRatio(ink, face), base).toBeGreaterThanOrEqual(TEXT);
      }
    }
  });

  test('the switch thumb remains distinct from the well in either state', () => {
    for (const thumb of faceColors('piece', 'onPrimary')) {
      for (const track of ['toggleOn', 'surfaceMuted'] as const) {
        for (const surface of faceColors('slot', track)) {
          expect(contrastRatio(thumb, surface), track).toBeGreaterThanOrEqual(
            GLYPH
          );
        }
      }
    }
  });

  test(`every text and glyph pair meets WCAG AA`, () => {
    const failures = PAIRS.flatMap(([fg, bg, minimum]) => {
      const value = ratio(fg, bg);
      return value >= minimum
        ? []
        : [`${fg} on ${bg}: ${value.toFixed(2)} < ${minimum}`];
    });
    expect(failures).toEqual([]);
  });
});

/**
 * Chrome is one violet plastic: the canvas, panels, wells, inks and edges
 * share a hue, so nothing in the frame competes with a board.
 */
const CHROME = [
  'background',
  'surface',
  'surfaceMuted',
  'surfaceElevated',
  'surfaceOverlay',
  'text',
  'textSecondary',
  'icon',
  'outline',
  'disabled',
  'onPrimarySoft',
] as const satisfies readonly ColorTokenName[];

/** Chrome roles stay within this many degrees of one hue. */
const CHROME_HUE_SPAN = 8;

/** The one accent: links, the primary fill, selection and focus. */
const ACCENT = [
  'tint',
  'tintHover',
  'tintActive',
  'primaryStrong',
  'focusRing',
] as const satisfies readonly ColorTokenName[];

/** Accent roles stay within this many degrees of one hue. */
const ACCENT_HUE_SPAN = 12;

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
  test(`chrome is one plastic, stepping up in light toward the viewer`, () => {
    const hues = CHROME.map((name) => hue(COLOR_PALETTE[name]));
    expect(hues.every(Number.isFinite)).toBe(true);
    expect(Math.max(...hues) - Math.min(...hues)).toBeLessThanOrEqual(
      CHROME_HUE_SPAN
    );
    const stack = [
      'surfaceMuted',
      'background',
      'surface',
      'surfaceElevated',
      'surfaceOverlay',
    ] as const;
    const steps = stack.map((name) => lightness(COLOR_PALETTE[name]));
    expect(steps).toEqual([...steps].sort((a, b) => a - b));
  });

  test(`chrome has exactly one accent hue`, () => {
    const hues = ACCENT.map((name) => hue(COLOR_PALETTE[name]));
    expect(hues.every(Number.isFinite)).toBe(true);
    expect(Math.max(...hues) - Math.min(...hues)).toBeLessThanOrEqual(
      ACCENT_HUE_SPAN
    );
  });
});

/** How far apart in L* the yellow and orange paths sit. */
const YELLOW_ORANGE_STEP = 8;

describe('path colors', () => {
  // regression: numberlink-light-yellow-olive — the light scheme's yellow
  // path was #8a6100, darker than its orange neighbour (L* 44 against 46),
  // so a "3" pair read as a muddy olive beside the orange "2". Yellow now
  // stays the lighter of the two by a clear step while it keeps 3:1 on the
  // canvas, as every path colour must.
  test(`yellow reads lighter than orange, not as olive`, () => {
    const colors = COLOR_PALETTE;
    const step = lightness(colors.pathYellow) - lightness(colors.pathOrange);
    expect(step).toBeGreaterThanOrEqual(YELLOW_ORANGE_STEP);
    expect(ratio('pathYellow', 'background')).toBeGreaterThanOrEqual(GLYPH);
  });
});
