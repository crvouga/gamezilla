import { COLOR_PALETTE, COLOR_REFERENCES } from './color-palette.ts';
import type { ColorTokenName } from './colors-types';
import designTokens from './design-tokens.json' with { type: 'json' };
import { tokenNames } from './design-tokens.ts';
import { documentMetrics } from './document-metrics.ts';
import { renderElevations } from './shadows.ts';

export const COLOR_TOKEN_NAMES: ColorTokenName[] = tokenNames(
  designTokens.color
);

export function kebab(name: string): string {
  return name.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase());
}

export function colorVar(name: ColorTokenName): string {
  return `var(--ui-color-${kebab(name)})`;
}

function percent(fraction: number): string {
  return `${Math.round(fraction * 1000) / 10}%`;
}

export function colorValue(name: ColorTokenName): string {
  const reference = COLOR_REFERENCES[name];
  if (reference === undefined) return COLOR_PALETTE[name];
  const primitive = colorVar(reference.primitive);
  if (reference.alpha === undefined) return primitive;
  return `color-mix(in srgb, ${primitive} ${percent(reference.alpha)}, transparent)`;
}

const ACCENT = `var(--ui-accent, ${colorVar('primary')})`;

export const LIGHTING = {
  '--ui-lighting-crown': '1',
  '--ui-lighting-shade': '1',
} as const;

export const FEEDBACK_MOTION = {
  '--ui-motion-lift': 'translateY(-1px)',
  '--ui-motion-press': 'translateY(3px)',
  '--ui-motion-raise': 'translateY(-4px)',
  '--ui-motion-nudge': 'scale(0.97)',
} as const;

export function materialVariables() {
  const v = colorVar;
  const weighted = (name: ColorTokenName, light: keyof typeof LIGHTING) =>
    `color-mix(in srgb, ${v(name)} calc(var(${light}) * 100%), transparent)`;
  const lit = (name: ColorTokenName) => weighted(name, '--ui-lighting-crown');
  const shaded = (name: ColorTokenName) =>
    weighted(name, '--ui-lighting-shade');
  const vertical = (top: ColorTokenName, bottom: ColorTokenName) =>
    `linear-gradient(180deg, ${v(top)}, ${v(bottom)})`;
  const finishes = {
    canvas: `radial-gradient(120% 90% at 18% 0%, ${v('surface')}, ${v('background')} 62%)`,
    surface: vertical('surfaceElevated', 'surface'),
    raised: vertical('surfaceOverlay', 'surfaceElevated'),
    'action-primary': vertical('primaryFace', 'primaryDeep'),
    'action-amber': vertical('amberTop', 'amberBottom'),
    'action-danger': vertical('coralTop', 'coral'),
    'action-success': vertical('mintTop', 'mint'),
    piece: `radial-gradient(circle at 30% 24%, ${lit('highlight')}, transparent 22%), radial-gradient(circle at 36% 30%, ${lit('sheen')}, transparent 64%), radial-gradient(circle at 50% 120%, ${shaded('shadowInner')}, transparent 62%)`,
    slot: `linear-gradient(180deg, ${shaded('shadowInner')}, transparent 55%)`,
    gloss: `linear-gradient(180deg, ${lit('highlight')}, transparent 55%)`,
    avatar: `linear-gradient(160deg, ${v('avatarTop')}, ${v('avatarBottom')})`,
    'pong-court': `radial-gradient(ellipse at 18% 12%, ${v('gamePongSurface')}, transparent 72%)`,
    'hearts-felt': `radial-gradient(ellipse at 28% 18%, ${v('gameHeartsSurface')}, ${v('gameHeartsCanvas')} 85%)`,
    'hearts-rail': `linear-gradient(135deg, ${v('gameHeartsSurface')}, ${v('gameHeartsCanvas')} 70%)`,
    'hearts-paper': `linear-gradient(135deg, ${v('boardCardFace')}, ${v('boardLight')})`,
    'quoridor-timber': `repeating-linear-gradient(96deg, transparent 0 8px, color-mix(in srgb, ${v('gameQuoridorInk')} 12%, transparent) 8px 12px), linear-gradient(135deg, ${v('gameQuoridorCanvas')}, ${v('gameQuoridorMuted')} 18%, ${v('gameQuoridorInk')})`,
    'quoridor-sand': `linear-gradient(145deg, ${v('gameQuoridorSurface')}, ${v('gameQuoridorCanvas')})`,
    'connect-four-rack': `radial-gradient(ellipse at 12% 0%, ${lit('sheen')}, transparent 65%), linear-gradient(145deg, ${v('gameConnectFourSurface')}, ${v('gameConnectFourCanvas')})`,
    'connect-four-hole': `radial-gradient(circle at 60% 85%, ${v('gameConnectFourSurface')}, ${v('gameConnectFourCanvas')} 70%)`,
    'connect-four-disc': `radial-gradient(ellipse at 30% 15%, ${lit('highlight')}, transparent 55%), linear-gradient(145deg, transparent 45%, ${shaded('shadowInner')})`,
    'sokoban-floor': `radial-gradient(circle at 34% 28%, ${v('gameSokobanSurface')}, ${v('gameSokobanFloorDeep')} 78%)`,
    'battleship-water': `linear-gradient(180deg, ${v('gameBattleshipWaterTop')}, ${v('gameBattleshipCanvas')})`,
    'bar-accent': `linear-gradient(180deg, color-mix(in srgb, ${ACCENT} 16%, transparent), transparent 75%), ${vertical('surfaceOverlay', 'surfaceElevated')}`,
  };

  return [
    ...Object.entries(finishes).map(
      ([name, value]) => [`--ui-finish-${name}`, value] as const
    ),
    ...Object.entries(renderElevations()).map(
      ([name, value]) => [`--ui-elev-${kebab(name)}`, value] as const
    ),
    ['--ui-drop-piece', `drop-shadow(0 2px 2px ${v('shadowSoft')})`] as const,
    ['--ui-drop-lifted', `drop-shadow(0 10px 8px ${v('shadowSoft')})`] as const,
    ['--ui-drop-halo', `drop-shadow(0 0 1px ${v('boardCardInk')})`] as const,
    ...Object.entries(FEEDBACK_MOTION),
    ...Object.entries(LIGHTING),
  ];
}

function growMaterials(
  css: string,
  all: readonly (readonly [string, string])[]
): Set<string> {
  const chosen = new Set<string>();
  let text = css;
  let grown = true;
  for (let pass = 0; grown && pass <= all.length; pass++) {
    grown = false;
    for (const [name, value] of all) {
      if (chosen.has(name) || !text.includes(`var(${name})`)) continue;
      chosen.add(name);
      text += value;
      grown = true;
    }
  }
  return chosen;
}

export function withDocumentPalette(css: string): string {
  const all = materialVariables();
  const chosen = growMaterials(css, all);
  const materials = all
    .filter(([name]) => chosen.has(name))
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
