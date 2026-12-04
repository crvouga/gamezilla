import { breakpoint } from './breakpoints';
import type { ColorScheme, ColorTokens } from './colors-types';
import {
  COLOR_TOKEN_NAMES,
  colorValue,
  colorVar,
  kebab,
  materialVariables,
} from './document-palette';
import { fonts } from './fonts';
import { layer } from './layers';
import { duration, easing } from './motion';
import { recordOf } from './record-of';
import {
  borderRadius,
  fontLeading,
  fontSize,
  fontWeight,
  lineHeight,
  opacity,
  radiusRole,
  spaceRole,
  spaceSize,
  spacing,
} from './scale';
import {
  barSize,
  controlSize,
  iconSize,
  maxWidth,
  ringSize,
  toggleSize,
} from './sizes';
import { textStyleCssLines } from './typography';

export const CSS_VAR_COLORS: ColorTokens = recordOf(COLOR_TOKEN_NAMES, (name) =>
  colorVar(name)
);

function paletteLines(scheme: ColorScheme, indent = '  '): string[] {
  const lines = [`${indent}color-scheme: ${scheme};`];
  for (const name of COLOR_TOKEN_NAMES) {
    lines.push(
      `${indent}--ui-color-${kebab(name)}: ${colorValue(name, scheme)};`
    );
  }
  for (const [name, value] of materialVariables()) {
    lines.push(`${indent}${name}: ${value};`);
  }
  lines.push(`${indent}--ui-shadow-float: var(--ui-elev-overlay);`);
  lines.push(`${indent}--ui-on-fg: var(--ui-color-text);`);
  lines.push(`${indent}--ui-on-fg-muted: var(--ui-color-text-secondary);`);
  lines.push(`${indent}--ui-on-icon: var(--ui-color-icon);`);
  return lines;
}

function rootBlock(): string {
  const lines = paletteLines('dark');
  for (const [key, value] of Object.entries(spacing)) {
    lines.push(`  --ui-space-${key.replace('.', '-')}: ${value}px;`);
  }
  for (const [key, value] of Object.entries(spaceRole)) {
    lines.push(`  --ui-space-${key}: ${value}px;`);
  }
  for (const [key, value] of Object.entries(fonts)) {
    lines.push(`  --ui-font-${key}: ${value};`);
  }
  for (const [key, value] of Object.entries(fontSize)) {
    lines.push(`  --ui-font-size-${key}: ${value}px;`);
  }
  for (const [key, value] of Object.entries(fontLeading)) {
    lines.push(`  --ui-leading-${key}: ${value}px;`);
  }
  for (const [key, value] of Object.entries(lineHeight)) {
    lines.push(`  --ui-line-height-${key}: ${value};`);
  }
  for (const [key, value] of Object.entries(borderRadius)) {
    lines.push(`  --ui-radius-${key}: ${value}px;`);
  }
  for (const [key, value] of Object.entries(duration)) {
    lines.push(`  --ui-duration-${key}: ${value}ms;`);
  }
  for (const [key, value] of Object.entries(easing)) {
    lines.push(`  --ui-easing-${key}: ${value};`);
  }
  lines.push(...semanticScaleLines());
  lines.push(...textStyleCssLines());
  return `:root {\n${lines.join('\n')}\n}`;
}

function schemeBlock(scheme: ColorScheme): string {
  return `[data-theme="${scheme}"] {\n${paletteLines(scheme).join('\n')}\n}`;
}

function systemLightBlock(): string {
  return `@media (prefers-color-scheme: light) {\n  :root:not([data-theme]) {\n${paletteLines('light', '    ').join('\n')}\n  }\n}`;
}

function percent(fraction: number): string {
  return `${Math.round(fraction * 1000) / 10}%`;
}

function semanticScaleLines(): string[] {
  const px = (prefix: string, scale: Readonly<Record<string, number>>) =>
    Object.entries(scale).map(
      ([key, value]) => `  --ui-${prefix}-${key}: ${value}px;`
    );
  const rawRadii = new Set(Object.keys(borderRadius));
  const namedRadii = Object.fromEntries(
    Object.entries(radiusRole).filter(([key]) => !rawRadii.has(key))
  );
  return [
    ...px('space', spaceSize),
    ...px('radius', namedRadii),
    ...Object.entries(fontWeight).map(
      ([key, value]) => `  --ui-font-weight-${key}: ${value};`
    ),
    ...px('icon-size', iconSize),
    ...px('control-size', controlSize),
    ...px('max-width', maxWidth),
    ...px('toggle', toggleSize),
    ...px('bar', barSize),
    ...px('ring', ringSize),
    ...px('breakpoint', breakpoint),
    ...Object.entries(layer).map(
      ([key, value]) => `  --ui-layer-${key}: ${value};`
    ),
    ...Object.entries(opacity).map(
      ([key, value]) => `  --ui-opacity-${key}: ${percent(value)};`
    ),
  ];
}

function lipBlock(): string {
  const lines = materialVariables()
    .filter(([, value]) => value.includes('var(--ui-lip'))
    .map(([name, value]) => `  ${name}: ${value};`);
  return `:where([data-face], [data-lip]) {\n${lines.join('\n')}\n}`;
}

function accentBlock(): string {
  const lines = materialVariables()
    .filter(([, value]) => value.includes('var(--ui-accent'))
    .map(([name, value]) => `  ${name}: ${value};`);
  return `:where([data-accent]) {\n${lines.join('\n')}\n}`;
}

export function renderTokensCss(): string {
  return `${[
    rootBlock(),
    schemeBlock('light'),
    schemeBlock('dark'),
    systemLightBlock(),
    lipBlock(),
    accentBlock(),
  ].join('\n\n')}\n`;
}
