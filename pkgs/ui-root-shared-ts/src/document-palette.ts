import { COLOR_PALETTE, COLOR_REFERENCES } from './color-palette.ts';
import type { ColorTokenName } from './colors-types';

import { documentMetrics } from './document-metrics.ts';
import { renderElevations } from './shadows.ts';
import { svgToDataUri } from './svg-data-uri.ts';

export const COLOR_TOKEN_NAMES = Object.keys(COLOR_PALETTE) as ColorTokenName[];

export function kebab(name: string): string {
  return name.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase());
}

export function colorVar(name: ColorTokenName): string {
  return `var(--ui-color-${kebab(name)})`;
}

/** `55%` for the fraction `0.55`, without binary-float noise. */
function percent(fraction: number): string {
  return `${Math.round(fraction * 1000) / 10}%`;
}

/**
 * A role that aliases a primitive reads the primitive's variable, so
 * overriding one primitive (`--ui-color-primary`) repaints every role
 * derived from it; a wash is the primitive at its opacity.
 */
export function colorValue(name: ColorTokenName): string {
  const reference = COLOR_REFERENCES[name];
  if (reference === undefined) return COLOR_PALETTE[name];
  const primitive = colorVar(reference.primitive);
  if (reference.alpha === undefined) return primitive;
  return `color-mix(in srgb, ${primitive} ${percent(reference.alpha)}, transparent)`;
}

/** The accent a space wears; `data-accent` elements set `--ui-accent`. */
const ACCENT = `var(--ui-accent, ${colorVar('primary')})`;

/**
 * Paper's fiber: fractal noise at 9% opacity, tiled. Its own color is
 * neutral, so it reads on whichever paper the palette names.
 */
const PAPER_GRAIN = svgToDataUri(
  '<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160"><filter id="g"><feTurbulence type="fractalNoise" baseFrequency=".85" numOctaves="3" stitchTiles="stitch"/><feColorMatrix values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 .09 0"/></filter><rect width="100%" height="100%" filter="url(#g)"/></svg>'
);

/**
 * Material finishes, called at build time by the stylesheet and first-paint
 * generators. One light sits at the upper left: plastic is lit along its
 * crown and shaded toward its base, wells hold shadow under their upper lip.
 * A key face is a vertical gradient from its lit stop to its shaded stop;
 * its lip and cast shadow are the `--ui-elev-button` composite.
 */
export function materialVariables() {
  const v = colorVar;
  const vertical = (top: ColorTokenName, bottom: ColorTokenName) =>
    `linear-gradient(180deg, ${v(top)}, ${v(bottom)})`;
  const finishes = {
    canvas: `radial-gradient(120% 90% at 18% 0%, ${v('surface')}, ${v('background')} 62%)`,
    surface: vertical('surfaceElevated', 'surface'),
    raised: vertical('surfaceOverlay', 'surfaceElevated'),
    well: `linear-gradient(180deg, ${v('shadowInner')}, transparent 45%)`,
    'action-primary': vertical('primaryFace', 'primaryDeep'),
    'action-amber': vertical('amberTop', 'amberBottom'),
    'action-secondary': vertical('surfaceOverlay', 'surfaceElevated'),
    'action-danger': vertical('coralTop', 'coral'),
    'action-success': vertical('mintTop', 'mint'),
    // A specular spot on the upper-left shoulder, clear of the center where a
    // piece carries its mark, over a gentle sheen and a shaded base.
    piece: `radial-gradient(circle at 30% 24%, ${v('highlight')}, transparent 22%), radial-gradient(circle at 36% 30%, ${v('sheen')}, transparent 64%), radial-gradient(circle at 50% 120%, ${v('shadowInner')}, transparent 62%)`,
    slot: `linear-gradient(180deg, ${v('shadowInner')}, transparent 55%)`,
    gloss: `linear-gradient(180deg, ${v('highlight')}, transparent 55%)`,
    avatar: `linear-gradient(160deg, ${v('avatarTop')}, ${v('avatarBottom')})`,
    // Each game's own material, used only on its board.
    'hearts-felt': `radial-gradient(ellipse at 28% 18%, ${v('gameHeartsSurface')}, ${v('gameHeartsCanvas')} 85%)`,
    'hearts-rail': `linear-gradient(135deg, ${v('gameHeartsSurface')}, ${v('gameHeartsCanvas')} 70%)`,
    'hearts-paper': `linear-gradient(135deg, ${v('boardCardFace')}, ${v('boardLight')})`,
    'quoridor-timber': `repeating-linear-gradient(96deg, transparent 0 8px, color-mix(in srgb, ${v('gameQuoridorInk')} 12%, transparent) 8px 12px), linear-gradient(135deg, ${v('gameQuoridorCanvas')}, ${v('gameQuoridorMuted')} 18%, ${v('gameQuoridorInk')})`,
    'quoridor-sand': `linear-gradient(145deg, ${v('gameQuoridorSurface')}, ${v('gameQuoridorCanvas')})`,
    'connect-four-rack': `radial-gradient(ellipse at 12% 0%, ${v('sheen')}, transparent 65%), linear-gradient(145deg, ${v('gameConnectFourSurface')}, ${v('gameConnectFourCanvas')})`,
    'connect-four-hole': `radial-gradient(circle at 60% 85%, ${v('gameConnectFourSurface')}, ${v('gameConnectFourCanvas')} 70%)`,
    'connect-four-disc': `radial-gradient(ellipse at 30% 15%, ${v('highlight')}, transparent 55%), linear-gradient(145deg, transparent 45%, ${v('shadowInner')})`,
    'sokoban-floor': `radial-gradient(circle at 34% 28%, ${v('gameSokobanSurface')}, ${v('gameSokobanFloorDeep')} 78%)`,
    'battleship-water': `linear-gradient(180deg, ${v('gameBattleshipWaterTop')}, ${v('gameBattleshipCanvas')})`,
    // Paper: the cream sheet the floating bars are cut from, under a fine
    // grain, and the keys printed on it. A destructive paper key is washed
    // with coral, never filled with it.
    paper: vertical('paper', 'paperShade'),
    'paper-grain': `url("${PAPER_GRAIN}")`,
    'paper-key': vertical('paperTop', 'paperShade'),
    'paper-key-danger': `linear-gradient(180deg, color-mix(in srgb, ${v('coral')} 10%, ${v('paperTop')}), color-mix(in srgb, ${v('coral')} 20%, ${v('paperShade')}))`,
    // A space's paper wears its accent (`--ui-accent`, set per space with
    // `data-accent`): a faint wash from the top, and a strip of tape.
    'paper-accent': `linear-gradient(180deg, color-mix(in srgb, ${ACCENT} 7%, transparent), transparent 70%), ${vertical('paper', 'paperShade')}`,
    tape: `linear-gradient(180deg, ${v('highlightFaint')}, transparent), linear-gradient(color-mix(in srgb, ${ACCENT} 82%, transparent), color-mix(in srgb, ${ACCENT} 82%, transparent))`,
  };

  return [
    ...Object.entries(finishes).map(
      ([name, value]) => [`--ui-finish-${name}`, value] as const
    ),
    ...Object.entries(renderElevations()).map(
      ([name, value]) => [`--ui-elev-${kebab(name)}`, value] as const
    ),
    // Filter shadows for drawn silhouettes (SVG pieces), which a box
    // shadow would outline as a square.
    ['--ui-drop-piece', `drop-shadow(0 2px 2px ${v('shadowSoft')})`] as const,
    ['--ui-drop-lifted', `drop-shadow(0 10px 8px ${v('shadowSoft')})`] as const,
  ];
}

/** Inline just the materials, palette colors and metrics used by the opening document. */
export function withDocumentPalette(css: string): string {
  const materials = materialVariables()
    .filter(([name]) => css.includes(`var(${name})`))
    .map(([name, value]) => `${name}:${value}`);
  const needed = new Set(
    COLOR_TOKEN_NAMES.filter((name) =>
      [css, ...materials].join('').includes(colorVar(name))
    )
  );
  for (const name of [...needed]) {
    const primitive = COLOR_REFERENCES[name]?.primitive;
    if (primitive !== undefined) needed.add(primitive);
  }
  const colors = [...needed].map(
    (name) => `--ui-color-${kebab(name)}:${colorValue(name)}`
  );
  return `:root{color-scheme:dark;${[...colors, ...materials].join(';')}}\n${documentMetrics(css)}\n${css}`;
}
