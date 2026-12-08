import { tokenNames } from './design-tokens';
import designTokens from './design-tokens.json' with { type: 'json' };

const { breakpoint, layer, motion, radius, size, space, tone, typography } =
  designTokens;

export type TokenScale = {
  readonly type: string;
  readonly list: string;
  readonly names: readonly string[];
};

const LINE_WIDTH = 80;

function spacingAndSurfaceScales(): TokenScale[] {
  return [
    {
      type: 'SpaceToken',
      list: 'SPACE_TOKENS',
      names: tokenNames(space.size),
    },
    {
      type: 'RadiusToken',
      list: 'RADIUS_TOKENS',
      names: tokenNames(radius.role),
    },
    {
      type: 'ColorTone',
      list: 'COLOR_TONES',
      names: [...tokenNames(tone.text), 'inherit'],
    },
    {
      type: 'SurfaceTone',
      list: 'SURFACE_TONES',
      names: [...tokenNames(tone.surface), 'transparent'],
    },
    {
      type: 'TextStyle',
      list: 'TEXT_STYLES',
      names: tokenNames(typography),
    },
    {
      type: 'IconSizeToken',
      list: 'ICON_SIZE_TOKENS',
      names: tokenNames(size.icon),
    },
  ];
}

function sizeAndMotionScales(): TokenScale[] {
  return [
    {
      type: 'BreakpointToken',
      list: 'BREAKPOINT_TOKENS',
      names: tokenNames(breakpoint),
    },
    {
      type: 'ControlSizeToken',
      list: 'CONTROL_SIZE_TOKENS',
      names: tokenNames(size.control),
    },
    {
      type: 'MaxWidthToken',
      list: 'MAX_WIDTH_TOKENS',
      names: [...tokenNames(size.maxWidth), 'full'],
    },
    {
      type: 'DurationToken',
      list: 'DURATION_TOKENS',
      names: tokenNames(motion.duration),
    },
    {
      type: 'EasingToken',
      list: 'EASING_TOKENS',
      names: tokenNames(motion.easing),
    },
    {
      type: 'LayerToken',
      list: 'LAYER_TOKENS',
      names: tokenNames(layer),
    },
  ];
}

export function tokenScales(): readonly TokenScale[] {
  return [...spacingAndSurfaceScales(), ...sizeAndMotionScales()];
}

function renderScale(scale: TokenScale): string {
  const quoted = scale.names.map((name) => `'${name}'`);
  const oneLine = `export const ${scale.list} = [${quoted.join(', ')}] as const;`;
  const array =
    oneLine.length <= LINE_WIDTH
      ? oneLine
      : `export const ${scale.list} = [\n${quoted
          .map((name) => `  ${name},\n`)
          .join('')}] as const;`;
  return [
    array,
    `export type ${scale.type} = (typeof ${scale.list})[number];`,
  ].join('\n');
}

export function renderTokenNamesTs(): string {
  return `${tokenScales().map(renderScale).join('\n\n')}\n`;
}
