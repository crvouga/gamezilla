import type ts from 'typescript';
import type { PackageKind } from './package-kind';
import { isComposer } from './package-kind';
import type { Report } from './pattern-shared';
import {
  AMBIGUOUS_HEX,
  COLOR_FUNCTION,
  DURATION,
  EASING,
  FONT_NAME,
  GENERIC_FONT,
  HEX_COLOR,
  LENGTH,
  MARGIN_CLASS,
  MEDIA_QUERY,
  PERCENT,
  UTILITY_CLASS,
  UTILITY_COMPANION,
} from './pattern-vocabulary';

const CSS_KEYWORD =
  /^(0|auto|solid|dashed|none|calc|var|min|max|clamp|[-+*/])$/;
function words(text: string): readonly string[] {
  return text.split(/[\s,;()'"`]+/).filter((word) => word.length > 0);
}

function namedVisualValue(trimmed: string): string | undefined {
  if (COLOR_FUNCTION.test(trimmed)) return 'a color function';
  if (EASING.test(trimmed)) return 'an easing curve';
  if (FONT_NAME.test(trimmed) || GENERIC_FONT.test(trimmed))
    return 'a font name';
  return undefined;
}

function isCssToken(token: string): boolean {
  return (
    LENGTH.test(token) ||
    PERCENT.test(token) ||
    DURATION.test(token) ||
    HEX_COLOR.test(token) ||
    CSS_KEYWORD.test(token)
  );
}

function tokenVisualValue(
  token: string,
  whole: boolean,
  cssOnly: boolean
): string | undefined {
  if (LENGTH.test(token)) return `the length \`${token}\``;
  if (HEX_COLOR.test(token) && (whole || !AMBIGUOUS_HEX.test(token)))
    return `the color \`${token}\``;
  if (PERCENT.test(token) && cssOnly) return `the size \`${token}\``;
  if (DURATION.test(token) && cssOnly) return `the duration \`${token}\``;
  return undefined;
}

function rawVisualValue(text: string): string | undefined {
  const trimmed = text.trim();
  if (trimmed.length === 0) return undefined;
  const named = namedVisualValue(trimmed);
  if (named !== undefined) return named;
  const tokens = words(trimmed);
  const whole = tokens.length === 1;
  const cssOnly = tokens.every(isCssToken);
  for (const token of tokens) {
    const hit = tokenVisualValue(token, whole, cssOnly);
    if (hit !== undefined) return hit;
  }
  return undefined;
}

function utilityClass(text: string): string | undefined {
  const tokens = text.split(/\s+/).filter((token) => token.length > 0);
  const hit = tokens.find((token) => UTILITY_CLASS.test(token));
  if (hit !== undefined) return hit;
  const bare = tokens.filter((token) => UTILITY_COMPANION.test(token));
  return tokens.length > 1 && bare.length === tokens.length
    ? bare[0]
    : undefined;
}

function marginClass(text: string): string | undefined {
  return text.split(/\s+/).find((token) => MARGIN_CLASS.test(token));
}

export function checkLiteral(
  node: ts.Node,
  text: string,
  kind: PackageKind,
  report: Report
): void {
  if (kind !== 'ui' && MEDIA_QUERY.test(text))
    report(
      node.getStart(),
      'media-query',
      'media query outside the design system; use breakpoint tokens'
    );
  if (kind === 'ui') {
    const margin = marginClass(text);
    if (margin !== undefined)
      report(
        node.getStart(),
        'outer-margin',
        `margin utility \`${margin}\`; spacing between siblings is the parent layout's gap`
      );
  }
  if (!isComposer(kind)) return;
  const raw = rawVisualValue(text);
  if (raw !== undefined)
    report(
      node.getStart(),
      'raw-visual-value',
      `${raw} is a raw visual value; use a design token`
    );
  const utility = utilityClass(text);
  if (utility !== undefined)
    report(
      node.getStart(),
      'utility-class',
      `utility class \`${utility}\`; layout and paint come from design-system props`
    );
}
