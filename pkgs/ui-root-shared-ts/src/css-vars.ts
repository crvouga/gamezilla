import { breakpoint } from './breakpoints';
import { CSS_VAR_COLORS } from './color-palette';
import type { ColorScheme, ColorTokenName } from './colors-types';
import {
  COLOR_TOKEN_NAMES,
  colorValue,
  kebab,
  materialVariables,
} from './document-palette';
import { fonts } from './fonts';
import { layer } from './layers';
import { duration, easing } from './motion';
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

export { CSS_VAR_COLORS };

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

export const GAME_SURFACE_NAMES = [
  'numberlink',
  'connect-four',
  'battleship',
  'quoridor',
  'sokoban',
  'word-tiles',
  'hearts',
  'pong',
  'light-cycles',
] as const;

export type GameSurfaceName = (typeof GAME_SURFACE_NAMES)[number];

export type GameSurfaceTokens = {
  readonly background: ColorTokenName;
  readonly surface: ColorTokenName;
  readonly surfaceMuted: ColorTokenName;
  readonly surfaceElevated: ColorTokenName;
  readonly surfaceOverlay: ColorTokenName;
  readonly text: ColorTokenName;
  readonly textSecondary: ColorTokenName;
  readonly border: ColorTokenName;
  readonly outline: ColorTokenName;
  readonly tint: ColorTokenName;
  readonly tintActive: ColorTokenName;
  readonly tintSubtle: ColorTokenName;
  readonly focusRing: ColorTokenName;
  readonly destructive: ColorTokenName;
  readonly warning: ColorTokenName;
  readonly success: ColorTokenName;
  readonly info: ColorTokenName;
  readonly destructiveSurface: ColorTokenName;
  readonly warningSurface: ColorTokenName;
  readonly successSurface: ColorTokenName;
  readonly infoSurface: ColorTokenName;
  readonly onDestructive: ColorTokenName;
  readonly onWarning: ColorTokenName;
  readonly onInfo: ColorTokenName;
  readonly onPrimary: ColorTokenName;
  readonly onSuccess: ColorTokenName;
};

type GameSurfaceSpec = {
  readonly canvas: ColorTokenName;
  readonly surface: ColorTokenName;
  readonly surfaceMuted?: ColorTokenName;
  readonly ink: ColorTokenName;
  readonly muted: ColorTokenName;
  readonly accent: ColorTokenName;
  readonly one: ColorTokenName;
  readonly two: ColorTokenName;
  readonly focusRing?: ColorTokenName;
  readonly destructive?: ColorTokenName;
  readonly destructiveSurface?: ColorTokenName;
  readonly success?: ColorTokenName;
  readonly warning?: ColorTokenName;
  readonly info?: ColorTokenName;
  readonly onDestructive?: ColorTokenName;
  readonly onWarning?: ColorTokenName;
};

function buildGameSurface(spec: GameSurfaceSpec): GameSurfaceTokens {
  return {
    background: spec.canvas,
    surface: spec.surface,
    surfaceMuted: spec.surfaceMuted ?? spec.surface,
    surfaceElevated: spec.surface,
    surfaceOverlay: spec.surface,
    text: spec.ink,
    textSecondary: spec.muted,
    border: spec.surface,
    outline: spec.muted,
    tint: spec.accent,
    tintActive: spec.accent,
    tintSubtle: spec.surface,
    focusRing: spec.focusRing ?? spec.accent,
    destructive: spec.destructive ?? spec.one,
    warning: spec.warning ?? spec.two,
    success: spec.success ?? spec.accent,
    info: spec.info ?? spec.accent,
    destructiveSurface: spec.destructiveSurface ?? spec.surface,
    warningSurface: spec.surface,
    successSurface: spec.surface,
    infoSurface: spec.surface,
    onDestructive: spec.onDestructive ?? spec.canvas,
    onWarning: spec.onWarning ?? spec.canvas,
    onInfo: spec.canvas,
    onPrimary: spec.canvas,
    onSuccess: spec.canvas,
  };
}

export const GAME_SURFACES: Readonly<
  Record<GameSurfaceName, GameSurfaceTokens>
> = {
  numberlink: buildGameSurface({
    canvas: 'gameNumberlinkCanvas',
    surface: 'gameNumberlinkSurface',
    ink: 'gameNumberlinkInk',
    muted: 'gameNumberlinkMuted',
    accent: 'gameNumberlinkAccent',
    one: 'gameNumberlinkOne',
    two: 'gameNumberlinkTwo',
  }),
  'connect-four': buildGameSurface({
    canvas: 'gameConnectFourCanvas',
    surface: 'gameConnectFourSurface',
    ink: 'gameConnectFourInk',
    muted: 'gameConnectFourMuted',
    accent: 'gameConnectFourAccent',
    one: 'gameConnectFourOne',
    two: 'gameConnectFourTwo',
    onDestructive: 'gameConnectFourOnOne',
    onWarning: 'gameConnectFourOnTwo',
  }),
  battleship: buildGameSurface({
    canvas: 'gameBattleshipCanvas',
    surface: 'gameBattleshipSurface',
    ink: 'gameBattleshipInk',
    muted: 'gameBattleshipMuted',
    accent: 'gameBattleshipAccent',
    one: 'gameBattleshipOne',
    two: 'gameBattleshipTwo',
  }),
  quoridor: buildGameSurface({
    canvas: 'gameQuoridorCanvas',
    surface: 'gameQuoridorSurface',
    ink: 'gameQuoridorInk',
    muted: 'gameQuoridorMuted',
    accent: 'gameQuoridorAccent',
    one: 'gameQuoridorOne',
    two: 'gameQuoridorTwo',
    success: 'gameQuoridorTwo',
    warning: 'gameQuoridorThree',
    info: 'gameQuoridorFour',
  }),
  sokoban: buildGameSurface({
    canvas: 'gameSokobanCanvas',
    surface: 'gameSokobanSurface',
    surfaceMuted: 'gameSokobanFloorDeep',
    ink: 'gameSokobanInk',
    muted: 'gameSokobanMuted',
    accent: 'gameSokobanAccent',
    focusRing: 'gameSokobanFocus',
    one: 'gameSokobanOne',
    two: 'gameSokobanTwo',
  }),
  'word-tiles': buildGameSurface({
    canvas: 'gameWordTilesCanvas',
    surface: 'gameWordTilesCanvas',
    ink: 'gameWordTilesInk',
    muted: 'gameWordTilesMuted',
    accent: 'gameWordTilesAccent',
    one: 'gameWordTilesOne',
    two: 'gameWordTilesTwo',
    onDestructive: 'boardCardInk',
    onWarning: 'boardCardInk',
  }),
  hearts: buildGameSurface({
    canvas: 'gameHeartsCanvas',
    surface: 'gameHeartsSurface',
    ink: 'gameHeartsInk',
    muted: 'gameHeartsMuted',
    accent: 'gameHeartsAccent',
    one: 'gameHeartsOne',
    two: 'gameHeartsTwo',
  }),
  pong: buildGameSurface({
    canvas: 'gamePongCanvas',
    surface: 'gamePongSurface',
    ink: 'gamePongInk',
    muted: 'gamePongMuted',
    accent: 'gamePongAccent',
    one: 'gamePongOne',
    two: 'gamePongTwo',
  }),
  'light-cycles': buildGameSurface({
    canvas: 'gameLightCyclesCanvas',
    surface: 'gameLightCyclesSurface',
    ink: 'gameLightCyclesInk',
    muted: 'gameLightCyclesMuted',
    accent: 'gameLightCyclesAccent',
    one: 'gameLightCyclesOne',
    two: 'gameLightCyclesTwo',
    destructive: 'gameLightCyclesDanger',
    destructiveSurface: 'gameLightCyclesDanger',
  }),
};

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

function gameSurfaceFinishBlock(): string {
  const lines = materialVariables()
    .filter(
      ([, value]) =>
        value.includes('var(--ui-color-surface') ||
        value.includes('var(--ui-color-background')
    )
    .map(([name, value]) => `  ${name}: ${value};`);
  return `:where([data-game-surface]) {\n${lines.join('\n')}\n}`;
}

function gameSurfaceBlock(name: GameSurfaceName): string {
  const lines = Object.entries(GAME_SURFACES[name]).flatMap(
    ([role, target]) => {
      const cssRole = kebab(role);
      const cssTarget = kebab(target);
      return [
        `  --ui-color-${cssRole}: var(--ui-color-${cssTarget});`,
        `  --color-${cssRole}: var(--ui-color-${cssRole});`,
      ];
    }
  );
  if (name === 'pong') {
    for (const player of [
      'player1',
      'player2',
      'player3',
      'player4',
    ] as const) {
      lines.push(
        `  --ui-color-${player}: ${colorValue(player, 'dark')};`,
        `  --color-${player}: var(--ui-color-${player});`
      );
    }
  }
  return `[data-game-surface="${name}"] {\n${lines.join('\n')}\n}`;
}

const THEME_RESETS: readonly string[] = [
  '--color-*: initial;',
  '--text-*: initial;',
  '--font-*: initial;',
  '--font-weight-*: initial;',
  '--leading-*: initial;',
  '--tracking-*: initial;',
  '--radius-*: initial;',
  '--shadow-*: initial;',
  '--inset-shadow-*: initial;',
  '--drop-shadow-*: initial;',
  '--text-shadow-*: initial;',
  '--blur-*: initial;',
  '--ease-*: initial;',
  '--animate-*: initial;',
  '--container-*: initial;',
  '--breakpoint-*: initial;',
  '--perspective-*: initial;',
  '--aspect-*: initial;',
];

const THEME_SYSTEM_COLORS: readonly string[] = [
  '--color-transparent: transparent;',
  '--color-current: currentColor;',
  '--color-inherit: inherit;',
  '--color-system-canvas: Canvas;',
  '--color-system-text: CanvasText;',
];

function themeFontLines(): readonly string[] {
  const weights = Object.keys(fontWeight).map((key) => {
    const cssKey = key === 'regular' ? 'normal' : key;
    return `  --font-weight-${cssKey}: var(--ui-font-weight-${key});`;
  });
  const textSteps = Object.keys(fontSize).flatMap((key) => [
    `  --text-${key}: var(--ui-font-size-${key});`,
    `  --text-${key}--line-height: var(--ui-leading-${key});`,
  ]);
  const lineHeights = [
    '  --leading-none: 1;',
    ...Object.keys(lineHeight).map(
      (key) => `  --leading-${key}: var(--ui-line-height-${key});`
    ),
  ];
  return [
    '  --font-sans: var(--ui-font-sans);',
    '  --font-display: var(--ui-font-display);',
    '  --font-mono: var(--ui-font-mono);',
    '  --default-font-family: var(--ui-font-sans);',
    '  --default-mono-font-family: var(--ui-font-mono);',
    '',
    ...textSteps,
    ...weights,
    ...lineHeights,
  ];
}

function themeScaleLines(): readonly string[] {
  const radii = [
    ...Object.keys(borderRadius).filter((key) => key !== 'none'),
    ...Object.keys(radiusRole).filter((key) => !(key in borderRadius)),
  ].map((key) => `  --radius-${key}: var(--ui-radius-${key});`);
  const spaces = Object.keys(spaceSize).map(
    (key) => `  --spacing-ui-${key}: var(--ui-space-${key});`
  );
  const controls = Object.keys(controlSize).map(
    (key) => `  --spacing-ui-control-${key}: var(--ui-control-size-${key});`
  );
  const icons = Object.keys(iconSize).map(
    (key) => `  --spacing-ui-icon-${key}: var(--ui-icon-size-${key});`
  );
  const widths = Object.keys(maxWidth).map(
    (key) => `  --container-ui-${key}: var(--ui-max-width-${key});`
  );
  const opacities = Object.keys(opacity).map(
    (key) => `  --opacity-${key}: var(--ui-opacity-${key});`
  );
  const layers = Object.keys(layer).map(
    (key) => `  --z-index-${kebab(key)}: var(--ui-layer-${key});`
  );
  const breaks = Object.entries(breakpoint).map(
    ([key, value]) => `  --breakpoint-${key}: ${value}px;`
  );
  return [
    ...radii,
    '',
    '  --shadow-float: var(--ui-shadow-float);',
    '',
    '  --ease-out: var(--ui-easing-standard);',
    '  --default-transition-duration: var(--ui-duration-fast);',
    '  --default-transition-timing-function: var(--ui-easing-standard);',
    '',
    ...breaks,
    '',
    ...spaces,
    ...controls,
    ...icons,
    ...widths,
    ...opacities,
    ...layers,
  ];
}

export function renderThemeCss(): string {
  const colors = COLOR_TOKEN_NAMES.map((name) => {
    const cssName = kebab(name);
    const single = `  --color-${cssName}: var(--ui-color-${cssName});`;
    return single.length > 80
      ? `  --color-${cssName}: var(\n    --ui-color-${cssName}\n  );`
      : single;
  });
  const body = [
    ...THEME_RESETS.map((line) => `  ${line}`),
    '',
    ...themeFontLines(),
    '',
    ...themeScaleLines(),
    '',
    ...THEME_SYSTEM_COLORS.map((line) => `  ${line}`),
    ...colors,
  ].join('\n');
  return `@theme {\n${body}\n}\n`;
}

export function renderTokensCss(): string {
  return `${[
    rootBlock(),
    schemeBlock('light'),
    schemeBlock('dark'),
    systemLightBlock(),
    lipBlock(),
    accentBlock(),
    gameSurfaceFinishBlock(),
    ...GAME_SURFACE_NAMES.map(gameSurfaceBlock),
  ].join('\n\n')}\n`;
}
