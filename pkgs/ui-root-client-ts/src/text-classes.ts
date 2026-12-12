import type { ColorTone } from '@pkgs/ui-root-shared-ts/token-names';
import { spaced } from './layout-classes';

export type TextAlign = 'start' | 'center' | 'end';

export type TextLines = 1 | 2 | 3 | 4 | 6;

export type TextWrap = 'normal' | 'nowrap' | 'break';

export type TextStyleProps = {
  /** Color role. Unset keeps the role's own color. */
  tone?: ColorTone | undefined;
  align?: TextAlign | undefined;
  /** Clamp to this many lines (was `line-clamp-*`). */
  lines?: TextLines | undefined;
  /**
   * Hold room for this many lines, so block text whose words change (a
   * hint, a refusal, a status) never moves what follows it.
   */
  holds?: TextLines | undefined;
  /** Scoreboard figures: ratings, clocks, prices, counts (was `textNumeral`). */
  numeral?: boolean | undefined;
  wrap?: TextWrap | undefined;
  /** `true` lets the text be selected, `false` forbids it. */
  selectable?: boolean | undefined;
  /**
   * Show each word with a capital first letter while the text itself keeps
   * its case (an id like `free` reads `Free`).
   */
  capitalize?: boolean | undefined;
};

const TONE: Readonly<Record<ColorTone, string>> = {
  default: 'text-text',
  secondary: 'text-text-secondary',
  tint: 'text-tint',
  destructive: 'text-destructive',
  success: 'text-success',
  reward: 'text-reward',
  warning: 'text-warning',
  info: 'text-info',
  'on-primary': 'text-on-primary',
  inherit: 'text-inherit',
};

const ALIGN: Readonly<Record<TextAlign, string>> = {
  start: 'text-start',
  center: 'text-center',
  end: 'text-end',
};

const LINES: Readonly<Record<TextLines, string>> = {
  1: 'block truncate',
  2: 'line-clamp-2',
  3: 'line-clamp-3',
  4: 'line-clamp-4',
  6: 'line-clamp-6',
};

const HOLDS: Readonly<Record<TextLines, string>> = {
  1: 'holdsLines1',
  2: 'holdsLines2',
  3: 'holdsLines3',
  4: 'holdsLines4',
  6: 'holdsLines6',
};

const WRAP: Readonly<Record<TextWrap, string>> = {
  normal: 'whitespace-pre-wrap',
  nowrap: 'whitespace-nowrap',
  break: 'wrap-anywhere',
};

export function toneClass(tone: ColorTone | undefined): string {
  return tone === undefined ? '' : TONE[tone];
}

function selectClass(selectable: boolean | undefined): string | undefined {
  if (selectable === undefined) return undefined;
  return selectable ? 'select-text' : 'select-none';
}

export function textStyleClass(style: TextStyleProps): string {
  return spaced([
    toneClass(style.tone),
    style.align === undefined ? undefined : ALIGN[style.align],
    style.lines === undefined ? undefined : LINES[style.lines],
    style.holds === undefined ? undefined : HOLDS[style.holds],
    style.numeral === true ? 'textNumeral' : undefined,
    style.wrap === undefined ? undefined : WRAP[style.wrap],
    selectClass(style.selectable),
    style.capitalize === true ? 'capitalize' : undefined,
  ]);
}
