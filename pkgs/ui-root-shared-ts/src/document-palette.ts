import {
  COLOR_PALETTE,
  COLOR_PALETTES,
  COLOR_REFERENCES,
  LIGHT_COLOR_OVERRIDES,
} from './color-palette.ts';
import type { ColorScheme, ColorTokenName } from './colors-types';
import designTokens from './design-tokens.json' with { type: 'json' };
import { tokenNames } from './design-tokens.ts';
import { documentMetrics } from './document-metrics.ts';
import { renderElevations } from './shadows.ts';

export const THEME_PREFERENCE_STORAGE_KEY = 'ui.prefs/color-scheme';
export const THEME_PREFERENCE_VALUE_ATTR = 'ui.prefs/value';
export const DOCUMENT_THEME_ATTRIBUTE = 'data-theme';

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

export function colorValue(
  name: ColorTokenName,
  scheme: ColorScheme = 'dark'
): string {
  if (scheme === 'light') {
    const override = LIGHT_COLOR_OVERRIDES[name];
    if (override !== undefined) return override;
  }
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
    'quoridor-timber': `repeating-linear-gradient(96deg, transparent 0 8px, color-mix(in srgb, ${v('gameQuoridorTimber')} 24%, transparent) 8px 12px), linear-gradient(135deg, ${v('gameQuoridorTimberMid')}, ${v('gameQuoridorTimber')})`,
    'quoridor-sand': `linear-gradient(145deg, ${v('gameQuoridorSurface')}, ${v('gameQuoridorCanvas')})`,
    'connect-four-rack': `radial-gradient(ellipse at 12% 0%, ${lit('sheen')}, transparent 65%), linear-gradient(145deg, ${v('gameConnectFourSurface')}, ${v('gameConnectFourCanvas')})`,
    'connect-four-hole': `radial-gradient(circle at 60% 85%, ${v('gameConnectFourSurface')}, ${v('gameConnectFourCanvas')} 70%)`,
    'connect-four-disc': `radial-gradient(ellipse at 30% 15%, ${lit('highlight')}, transparent 55%), linear-gradient(145deg, transparent 45%, ${shaded('shadowInner')})`,
    'sokoban-floor': `radial-gradient(circle at 34% 28%, ${v('gameSokobanSurface')}, ${v('gameSokobanFloorDeep')} 78%)`,
    'battleship-water': `radial-gradient(ellipse at 32% 18%, color-mix(in srgb, ${v('gameBattleshipSurface')} 58%, transparent), transparent 64%), linear-gradient(180deg, ${v('gameBattleshipWaterTop')}, ${v('gameBattleshipCanvas')})`,
    'battleship-radar': `radial-gradient(circle at 50% 50%, color-mix(in srgb, ${v('gameBattleshipAccent')} 16%, transparent) 0%, color-mix(in srgb, ${v('gameBattleshipWaterTop')} 52%, ${v('gameBattleshipCanvas')}) 54%, ${v('gameBattleshipCanvas')} 100%)`,
    'battleship-bezel': `linear-gradient(160deg, color-mix(in srgb, ${v('gameBattleshipSurface')} 86%, ${v('gameBattleshipInk')}), ${v('gameBattleshipCanvas')})`,
    'battleship-hit': `radial-gradient(circle at 38% 32%, ${v('gameBattleshipTwo')}, ${v('gameBattleshipOne')} 68%)`,
    'battleship-splash': `radial-gradient(circle at 50% 50%, color-mix(in srgb, ${v('gameBattleshipInk')} 26%, transparent) 0 34%, transparent 38% 64%, color-mix(in srgb, ${v('gameBattleshipAccent')} 55%, transparent) 66% 80%, transparent 84%)`,
    'battleship-sweep': `conic-gradient(from 0deg, transparent 0deg 292deg, color-mix(in srgb, ${v('gameBattleshipAccent')} 14%, transparent) 338deg, color-mix(in srgb, ${v('gameBattleshipAccent')} 34%, transparent) 360deg)`,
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

function documentSchemeDeclarations(
  needed: ReadonlySet<ColorTokenName>,
  materials: readonly string[],
  scheme: ColorScheme
): string {
  const colors = [...needed].map(
    (name) => `--ui-color-${kebab(name)}:${colorValue(name, scheme)}`
  );
  return `color-scheme:${scheme};${[...colors, ...materials].join(';')}`;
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
  const dark = documentSchemeDeclarations(needed, materials, 'dark');
  const light = documentSchemeDeclarations(needed, materials, 'light');
  return [
    `:root{${dark}}`,
    `:root[data-theme="light"]{${light}}`,
    `@media (prefers-color-scheme:light){:root:not([data-theme]){${light}}}`,
    documentMetrics(css),
    css,
  ].join('\n');
}

export function documentThemeBootScript(): string {
  const key = JSON.stringify(THEME_PREFERENCE_STORAGE_KEY);
  const attr = JSON.stringify(THEME_PREFERENCE_VALUE_ATTR);
  const darkBg = JSON.stringify(COLOR_PALETTES.dark.background);
  const lightBg = JSON.stringify(COLOR_PALETTES.light.background);
  return `(function(){var s;try{var r=JSON.parse(localStorage.getItem(${key})||"null");s=r&&r[${attr}];}catch(_){}if(s!=="light"&&s!=="dark"){s=matchMedia("(prefers-color-scheme: light)").matches?"light":"dark";}document.documentElement.setAttribute("data-theme",s);var m=document.querySelector('meta[name="theme-color"]');if(m)m.setAttribute("content",s==="light"?${lightBg}:${darkBg});})();`;
}
