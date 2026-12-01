import type { JSX } from '@solidjs/web';
import { For, Match, Switch } from 'solid-js';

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
