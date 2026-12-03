import type { ComponentDataSet } from '@pkgs/ui-root-shared-ts/component-id';
import { componentDataAttrs } from '@pkgs/ui-root-shared-ts/component-id';
import { resolveColor } from '@pkgs/ui-root-shared-ts/resolve-color';
import { iconSize } from '@pkgs/ui-root-shared-ts/sizes';
import type {
  ColorTone,
  IconSizeToken,
} from '@pkgs/ui-root-shared-ts/token-names';
import { textToneColor } from '@pkgs/ui-root-shared-ts/tones';
import type { JSX } from '@solidjs/web';
import type { Component } from 'solid-js';
import { For, Match, Switch } from 'solid-js';
import { useThemeTokens } from '../theme-context/index';

declare const pixelBrand: unique symbol;

export type IconPixels = number & { readonly [pixelBrand]: true };

export function iconPixels(value: number): IconPixels {
  return value as IconPixels;
}

export type IconProps = {
  size?: IconSizeToken | IconPixels | undefined;
  tone?: ColorTone | undefined;
  bold?: boolean | undefined;
  color?: string | undefined;
  strokeWidth?: number | undefined;
  label?: string | undefined;
  dataSet?: ComponentDataSet | undefined;
};

export type IconComponent = Component<IconProps>;

const DEFAULT_ICON_COLOR = 'var(--ui-on-icon)';
const STROKE_DEFAULT = 2;
const STROKE_BOLD = 2.5;

const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';

function inkOf(
  props: IconProps,
  colors: Parameters<typeof resolveColor>[1]
): string {
  if (props.color !== undefined) {
    return resolveColor(props.color, colors) ?? DEFAULT_ICON_COLOR;
  }
  if (props.tone === undefined) return DEFAULT_ICON_COLOR;
  if (props.tone === 'inherit') return 'currentColor';
  return colors[textToneColor[props.tone]];
}

export function iconEdge(size: IconProps['size']): number {
  return typeof size === 'number' ? size : iconSize[size ?? 'md'];
}

function strokeOf(width: number | undefined, bold: boolean): number {
  return width ?? (bold ? STROKE_BOLD : STROKE_DEFAULT);
}

export function createIcon(pathData: string): IconComponent {
  return function Icon(props: IconProps): JSX.Element {
    const tokens = useThemeTokens();
    const color = (): string => inkOf(props, tokens.colors);
    const edge = (): number => iconEdge(props.size);
    return (
      <span
        class="box inline-flex items-center justify-center shrink-0"
        data-icon-family="system"
        role={props.label === undefined ? undefined : 'img'}
        aria-label={props.label}
        aria-hidden={props.label === undefined ? 'true' : undefined}
        {...componentDataAttrs('Icon', props.dataSet)}
      >
        <svg
          xmlns={SVG_NAMESPACE}
          width={edge()}
          height={edge()}
          viewBox="0 0 20 20"
          fill={color()}
          stroke={color()}
          stroke-width={
            Math.max(0, strokeOf(props.strokeWidth, props.bold === true) - 2) /
            2
          }
          aria-hidden="true"
        >
          <path d={pathData} />
        </svg>
      </span>
    );
  };
}

export type FinishStopRole = 'tone' | 'lit' | 'shade';

export type FinishStop = {
  readonly at: number;
  readonly role: FinishStopRole;
  readonly color?: string | undefined;
  readonly opacity?: number | undefined;
};

export type SvgFinishShape =
  | { readonly kind: 'linear'; readonly x2: string; readonly y2: string }
  | {
      readonly kind: 'radial';
      readonly cx: string;
      readonly cy: string;
      readonly r: string;
    };

export type SvgFinishProps = {
  readonly id: string;
  readonly tone: string;
  readonly shape: SvgFinishShape;
  readonly stops: readonly FinishStop[];
};

const WEIGHT = {
  lit: 'var(--ui-lighting-crown)',
  shade: 'var(--ui-lighting-shade)',
} as const;

function stopStyle(stop: FinishStop, tone: string): JSX.CSSProperties {
  if (stop.role === 'tone' || stop.color === undefined) {
    return { 'stop-color': tone };
  }
  const weight = WEIGHT[stop.role];
  return {
    'stop-color': `color-mix(in srgb, ${stop.color} calc(${weight} * 100%), ${tone})`,
    ...(stop.opacity === undefined
      ? {}
      : { 'stop-opacity': `calc(${stop.opacity} * ${weight})` }),
  };
}

/**
 * `SvgFinish` -- the gradient a drawn shape takes its depth from. A `tone`
 * stop is the shape's own color; `lit` and `shade` stops are weighted by the
 * theme's `--ui-lighting-crown` and `--ui-lighting-shade`, so a flat theme
 * draws the plain tone and a skeuomorphic one adds the light.
 *
 * @example
 * ```tsx
 * <SvgFinish id="disc" tone="var(--ui-color-tint)" shape={{ kind: 'radial', cx: '35%', cy: '30%', r: '70%' }} stops={[{ at: 0, role: 'lit', color: 'white' }, { at: 1, role: 'tone' }]} />
 * ```
 */
export function SvgFinish(props: SvgFinishProps): JSX.Element {
  const body = () => (
    <For each={props.stops}>
      {(stop) => (
        <stop offset={String(stop.at)} style={stopStyle(stop, props.tone)} />
      )}
    </For>
  );
  const linear = () => {
    const shape = props.shape;
    return shape.kind === 'linear' ? shape : undefined;
  };
  const radial = () => {
    const shape = props.shape;
    return shape.kind === 'radial' ? shape : undefined;
  };
  return (
    <Switch>
      <Match when={linear()} keyed>
        {(shape) => (
          <linearGradient id={props.id} x2={shape.x2} y2={shape.y2}>
            {body()}
          </linearGradient>
        )}
      </Match>
      <Match when={radial()} keyed>
        {(shape) => (
          <radialGradient id={props.id} cx={shape.cx} cy={shape.cy} r={shape.r}>
            {body()}
          </radialGradient>
        )}
      </Match>
    </Switch>
  );
}
