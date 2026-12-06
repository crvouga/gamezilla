import type {
  BoardPromotionPalette,
  BoardTheme,
} from '@pkgs/chess-board-core-shared-ts/types';
import {
  COLOR_PALETTES,
  isColorTokenName,
} from '@pkgs/ui-root-shared-ts/color-palette';
import type { ColorScheme } from '@pkgs/ui-root-shared-ts/colors-types';
import {
  bestOnColor,
  contrastRatio,
  ON_DARK,
  ON_LIGHT,
  parseColor,
} from '@pkgs/ui-root-shared-ts/contrast';
import { CSS_VAR_COLORS } from '@pkgs/ui-root-shared-ts/css-vars';

const COLOR_VAR = /var\((--ui-color-[\w-]+)\)/g;

function paletteVarMap(scheme: ColorScheme): ReadonlyMap<string, string> {
  const palette = COLOR_PALETTES[scheme];
  return new Map(
    Object.entries(CSS_VAR_COLORS).flatMap(([name, reference]) => {
      const match = /^var\((--ui-color-[\w-]+)\)$/.exec(reference);
      if (match?.[1] === undefined || !isColorTokenName(name)) return [];
      return [[match[1], palette[name]]];
    })
  );
}

const PALETTE_BY_SCHEME: Readonly<
  Record<ColorScheme, ReadonlyMap<string, string>>
> = {
  dark: paletteVarMap('dark'),
  light: paletteVarMap('light'),
};

export function resolveBoardColor(
  value: string,
  scheme: ColorScheme = 'dark'
): string {
  return value.replace(
    COLOR_VAR,
    (whole, name: string) => PALETTE_BY_SCHEME[scheme].get(name) ?? whole
  );
}

function defaultPromotionPalette(
  squares: {
    lightSquare: string;
    darkSquare: string;
  },
  scheme: ColorScheme = 'dark'
): BoardPromotionPalette {
  return {
    backdrop: CSS_VAR_COLORS.scrim,
    surface: squares.lightSquare,
    surfaceActive: squares.lightSquare,
    cancel: squares.darkSquare,
    ink: bestOnColor(resolveBoardColor(squares.darkSquare, scheme)).fg,
  };
}

export function defaultBoardTheme(scheme: ColorScheme = 'dark'): BoardTheme {
  const c = CSS_VAR_COLORS;
  const lightSquare = c.boardLight;
  const darkSquare = c.boardDark;
  return {
    lightSquare,
    darkSquare,
    border: c.boardBorder,
    lastMove: c.boardHighlight,
    selected: c.boardSelected,
    premove: c.boardPremove,
    hover: c.boardHover,
    legalMoveDot: c.boardMoveDot,
    legalMoveCaptureRing: c.boardMoveDot,
    check: c.boardCheck,
    feedback: {
      check: c.success,
      cross: c.destructive,
      exclamation: c.warning,
      doubleExclam: c.info,
      question: c.tint,
      questionExclam: c.reward,
      dot: c.textSecondary,
    },
    arrows: {
      primary: c.success,
      secondary: c.info,
      alt: c.reward,
      danger: c.destructive,
      muted: c.textSecondary,
    },
    promotion: defaultPromotionPalette({ lightSquare, darkSquare }, scheme),
  };
}

export function mergeBoardTheme(
  base: BoardTheme,
  override: Partial<BoardTheme> | undefined,
  scheme: ColorScheme = 'dark'
): BoardTheme {
  if (override === undefined) return base;
  const lightSquare = override.lightSquare ?? base.lightSquare;
  const darkSquare = override.darkSquare ?? base.darkSquare;
  const derivedPromotion = defaultPromotionPalette(
    { lightSquare, darkSquare },
    scheme
  );
  return {
    ...base,
    ...override,
    lightSquare,
    darkSquare,
    feedback: { ...base.feedback, ...override.feedback },
    arrows: { ...base.arrows, ...override.arrows },
    promotion: { ...derivedPromotion, ...override.promotion },
  };
}

function mixHex(a: string, b: string, amount: number): string {
  const from = parseColor(a);
  const to = parseColor(b);
  if (from === null || to === null) return a;
  const channel = (start: number, end: number): string =>
    Math.round(start + (end - start) * amount)
      .toString(16)
      .padStart(2, '0');
  return `#${channel(from.r, to.r)}${channel(from.g, to.g)}${channel(from.b, to.b)}`;
}

function readableInk(tonal: string, square: string): string {
  const ink = parseColor(tonal);
  const surface = parseColor(square);
  return ink && surface && contrastRatio(ink, surface) >= 4.5
    ? tonal
    : bestOnColor(square).fg;
}

function coordinateInks(
  theme: BoardTheme,
  scheme: ColorScheme
): Record<string, string> {
  if (
    theme.lightSquare === CSS_VAR_COLORS.boardLight &&
    theme.darkSquare === CSS_VAR_COLORS.boardDark &&
    theme.border === CSS_VAR_COLORS.boardBorder
  ) {
    return {
      '--chess-coord-on-light': CSS_VAR_COLORS.boardCoordOnLight,
      '--chess-coord-on-dark': CSS_VAR_COLORS.boardCoordOnDark,
    };
  }
  const border = resolveBoardColor(theme.border, scheme);
  const light = resolveBoardColor(theme.lightSquare, scheme);
  const dark = resolveBoardColor(theme.darkSquare, scheme);
  return {
    '--chess-coord-on-light': readableInk(
      mixHex(border, ON_LIGHT.fg, 0.32),
      light
    ),
    '--chess-coord-on-dark': readableInk(mixHex(light, ON_DARK.fg, 0.7), dark),
  };
}

function focusBand(theme: BoardTheme, scheme: ColorScheme): string {
  const light = parseColor(resolveBoardColor(theme.lightSquare, scheme));
  const dark = parseColor(resolveBoardColor(theme.darkSquare, scheme));
  const weakest = (ink: string): number => {
    const rgb = parseColor(ink);
    if (!rgb || !light || !dark) return 0;
    return Math.min(contrastRatio(rgb, light), contrastRatio(rgb, dark));
  };
  return weakest(ON_DARK.fg) > weakest(ON_LIGHT.fg) ? ON_DARK.fg : ON_LIGHT.fg;
}

export function boardThemeToCssVars(
  theme: BoardTheme,
  scheme: ColorScheme = 'dark'
): Record<string, string> {
  return {
    '--chess-sq-light': theme.lightSquare,
    '--chess-sq-dark': theme.darkSquare,
    '--chess-border': theme.border,
    '--chess-last-move': theme.lastMove,
    '--chess-selected': theme.selected,
    '--chess-premove': theme.premove,
    '--chess-hover': theme.hover,
    '--chess-check': theme.check,
    '--chess-legal-dot': theme.legalMoveDot,
    '--chess-legal-ring': theme.legalMoveCaptureRing,
    '--chess-focus-band': focusBand(theme, scheme),
    ...coordinateInks(theme, scheme),
  };
}
