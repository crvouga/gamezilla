import type {
  BoardPromotionPalette,
  BoardTheme,
} from '@pkgs/chess-board-core-shared-ts/types';
import {
  COLOR_PALETTE,
  isColorTokenName,
} from '@pkgs/ui-root-shared-ts/color-palette';
import {
  bestOnColor,
  contrastRatio,
  ON_DARK,
  ON_LIGHT,
  parseColor,
} from '@pkgs/ui-root-shared-ts/contrast';
import { CSS_VAR_COLORS } from '@pkgs/ui-root-shared-ts/css-vars';

const COLOR_VAR = /var\((--ui-color-[\w-]+)\)/g;

const PALETTE_BY_VAR: ReadonlyMap<string, string> = new Map(
  Object.entries(CSS_VAR_COLORS).flatMap(([name, reference]) => {
    const match = /^var\((--ui-color-[\w-]+)\)$/.exec(reference);
    if (match?.[1] === undefined || !isColorTokenName(name)) return [];
    return [[match[1], COLOR_PALETTE[name]]];
  })
);

export function resolveBoardColor(value: string): string {
  return value.replace(
    COLOR_VAR,
    (whole, name: string) => PALETTE_BY_VAR.get(name) ?? whole
  );
}

function defaultPromotionPalette(squares: {
  lightSquare: string;
  darkSquare: string;
}): BoardPromotionPalette {
  return {
    backdrop: CSS_VAR_COLORS.scrim,
    surface: squares.lightSquare,
    surfaceActive: squares.lightSquare,
    cancel: squares.darkSquare,
    ink: bestOnColor(resolveBoardColor(squares.darkSquare)).fg,
  };
}

export function defaultBoardTheme(): BoardTheme {
  const c = CSS_VAR_COLORS;
  const lightSquare = c.boardLight;
  const darkSquare = c.boardDark;
  return {
    lightSquare,
    darkSquare,
    border: c.surfaceElevated,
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
    promotion: defaultPromotionPalette({ lightSquare, darkSquare }),
  };
}

export function mergeBoardTheme(
  base: BoardTheme,
  override: Partial<BoardTheme> | undefined
): BoardTheme {
  if (override === undefined) return base;
  const lightSquare = override.lightSquare ?? base.lightSquare;
  const darkSquare = override.darkSquare ?? base.darkSquare;
  const derivedPromotion = defaultPromotionPalette({ lightSquare, darkSquare });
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

function coordinateInks(theme: BoardTheme): Record<string, string> {
  const border = resolveBoardColor(theme.border);
  const light = resolveBoardColor(theme.lightSquare);
  const dark = resolveBoardColor(theme.darkSquare);
  return {
    '--chess-coord-on-light': readableInk(
      mixHex(border, ON_LIGHT.fg, 0.32),
      light
    ),
    '--chess-coord-on-dark': readableInk(mixHex(light, ON_DARK.fg, 0.7), dark),
  };
}

function focusBand(theme: BoardTheme): string {
  const light = parseColor(resolveBoardColor(theme.lightSquare));
  const dark = parseColor(resolveBoardColor(theme.darkSquare));
  const weakest = (ink: string): number => {
    const rgb = parseColor(ink);
    if (!rgb || !light || !dark) return 0;
    return Math.min(contrastRatio(rgb, light), contrastRatio(rgb, dark));
  };
  return weakest(ON_DARK.fg) > weakest(ON_LIGHT.fg) ? ON_DARK.fg : ON_LIGHT.fg;
}

export function boardThemeToCssVars(theme: BoardTheme): Record<string, string> {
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
    '--chess-focus-band': focusBand(theme),
    ...coordinateInks(theme),
  };
}
