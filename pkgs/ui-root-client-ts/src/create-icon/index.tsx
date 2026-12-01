import type { ComponentDataSet } from '@pkgs/ui-root-shared-ts/component-id';
import { componentDataAttrs } from '@pkgs/ui-root-shared-ts/component-id';
import { resolveColor } from '@pkgs/ui-root-shared-ts/resolve-color';
import type { JSX } from '@solidjs/web';
import type { Component } from 'solid-js';
import { For, Match, Switch } from 'solid-js';
import { useThemeTokens } from '../theme-context/index';

export type IconProps = {
  size?: number | undefined;
  /** Color token name or CSS color. When omitted, uses `var(--ui-on-icon)`. */
  color?: string | undefined;
  strokeWidth?: number | undefined;
  /** Accessible name; omitted icons are `aria-hidden` (decorative). */
  label?: string | undefined;
  dataSet?: ComponentDataSet | undefined;
};

export type IconComponent = Component<IconProps>;

const DEFAULT_SIZE = 20;
const DEFAULT_ICON_COLOR = 'var(--ui-on-icon)';

const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';

export function createIcon(pathData: string): IconComponent {
  return function Icon(props: IconProps): JSX.Element {
    const tokens = useThemeTokens();
    const color = (): string => {
      if (props.color === undefined) return DEFAULT_ICON_COLOR;
      return resolveColor(props.color, tokens.colors) ?? DEFAULT_ICON_COLOR;
    };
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
          width={props.size ?? DEFAULT_SIZE}
          height={props.size ?? DEFAULT_SIZE}
          viewBox="0 0 20 20"
          fill={color()}
          stroke={color()}
          stroke-width={Math.max(0, (props.strokeWidth ?? 2) - 2) / 2}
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
  /** The lit or shaded color the stop departs toward; a `tone` stop is the tone itself. */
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
  /** The gradient's id; paint with `fill="url(#id)"`. */
  readonly id: string;
  /** The object's own color. Lit and shaded stops depart from it. */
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
 * `SvgFinish` -- the gradient of a drawn object, expressed as a tone with lit
 * and shaded stops. How far the finish departs from the tone is the theme's
 * lighting (`--ui-lighting-crown`, `--ui-lighting-shade`), so a drawing takes
 * its depth from the same model as every stylesheet and a flat theme paints
 * the tone. Drawing code never writes a gradient of its own.
 *
 * @example
 * ```tsx
 * <defs>
 *   <SvgFinish id="paddle" tone="var(--ui-color-player1)"
 *     shape={{ kind: 'linear', x2: '1', y2: '0.25' }}
 *     stops={[{ at: 0, role: 'lit', color: 'var(--ui-color-highlight)' }, { at: 1, role: 'tone' }]} />
 * </defs>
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
