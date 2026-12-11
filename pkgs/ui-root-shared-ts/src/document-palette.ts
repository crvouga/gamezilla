import {
  COLOR_PALETTE,
  COLOR_PALETTES,
  COLOR_REFERENCES,
  LIGHT_COLOR_OVERRIDES,
} from './color-palette.ts';
import type { ColorScheme, ColorTokenName } from './colors-types';
import {
  colorVar,
  DOCUMENT_THEME_ATTRIBUTE,
  kebab,
  THEME_PREFERENCE_STORAGE_KEY,
  THEME_PREFERENCE_VALUE_ATTR,
} from './colors-types.ts';
import designTokens from './design-tokens.json' with { type: 'json' };
import { tokenNames } from './design-tokens.ts';
import { documentMetrics } from './document-metrics.ts';
import { renderElevations } from './shadows.ts';

export {
  colorVar,
  DOCUMENT_THEME_ATTRIBUTE,
  kebab,
  THEME_PREFERENCE_STORAGE_KEY,
  THEME_PREFERENCE_VALUE_ATTR,
};

export const COLOR_TOKEN_NAMES: ColorTokenName[] = tokenNames(
  designTokens.color
);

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

export const LIGHTING = {
  '--ui-lighting-crown': '0',
  '--ui-lighting-shade': '0.5',
} as const;

export const FEEDBACK_MOTION = {
  '--ui-motion-lift': 'translateY(-1px)',
  '--ui-motion-press': 'translateY(2px)',
  '--ui-motion-raise': 'translateY(-2px)',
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
  const flat = (name: ColorTokenName) => vertical(name, name);
  const finishes = {
    canvas: 'none',
    surface: 'none',
    raised: 'none',
    'action-primary': vertical('primaryFace', 'primaryDeep'),
    'action-amber': vertical('amber', 'amberBottom'),
    'action-danger': flat('coral'),
    'action-success': flat('mint'),
    piece: 'none',
    slot: 'none',
    gloss: 'none',
    avatar: `linear-gradient(160deg, ${v('avatarTop')}, ${v('avatarBottom')})`,
    'pong-court': 'none',
    'hearts-felt': flat('gameHeartsCanvas'),
    'hearts-rail': flat('gameHeartsSurface'),
    'hearts-paper': flat('boardCardFace'),
    'quoridor-timber': flat('gameQuoridorTimberMid'),
    'quoridor-sand': flat('gameQuoridorSurface'),
    'connect-four-rack': flat('gameConnectFourSurface'),
    'connect-four-hole': flat('gameConnectFourCanvas'),
    'connect-four-disc': `radial-gradient(ellipse at 30% 15%, ${lit('highlight')}, transparent 55%), linear-gradient(145deg, transparent 45%, ${shaded('shadowInner')})`,
    'sokoban-floor': flat('gameSokobanFloorDeep'),
    'battleship-water': flat('gameBattleshipWaterTop'),
    'battleship-radar': flat('gameBattleshipWaterTop'),
    'battleship-bezel': flat('gameBattleshipCanvas'),
    'battleship-hit': flat('gameBattleshipOne'),
    'battleship-splash': `radial-gradient(circle at 50% 50%, color-mix(in srgb, ${v('gameBattleshipInk')} 26%, transparent) 0 34%, transparent 38% 64%, color-mix(in srgb, ${v('gameBattleshipAccent')} 55%, transparent) 66% 80%, transparent 84%)`,
    'battleship-sweep': `conic-gradient(from 0deg, transparent 0deg 292deg, color-mix(in srgb, ${v('gameBattleshipAccent')} 14%, transparent) 338deg, color-mix(in srgb, ${v('gameBattleshipAccent')} 34%, transparent) 360deg)`,
    'bar-accent': 'none',
  };

  return [
    ...Object.entries(finishes).map(
      ([name, value]) => [`--ui-finish-${name}`, value] as const
    ),
    ...Object.entries(renderElevations()).map(
      ([name, value]) => [`--ui-elev-${kebab(name)}`, value] as const
    ),
    ['--ui-drop-piece', `drop-shadow(0 1px 1px ${v('shadowSoft')})`] as const,
    ['--ui-drop-lifted', `drop-shadow(0 6px 6px ${v('shadowSoft')})`] as const,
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
