import { formatCompactNumber } from '@pkgs/intl-format-client-ts/compact-number';
import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { colorVar } from '@pkgs/ui-root-shared-ts/colors-types';
import type { ComponentDataSet } from '@pkgs/ui-root-shared-ts/component-id';
import { dataAttrs } from '@pkgs/ui-root-shared-ts/component-id';
import { resolveColor } from '@pkgs/ui-root-shared-ts/resolve-color';
import type { JSX } from '@solidjs/web';
import { Button as SdkButton } from '@ui-sdk/solid/button';
import { createMemo, For, children as resolveChildren, Show } from 'solid-js';
import {
  type AvatarPixels,
  type AvatarSizeName,
  avatarSizePx,
} from '../avatar/index';
import { useThemeTokens, useUiCue } from '../theme-context/index';

export type AvatarGroupProps = {
  /** Avatar diameter: a named step; sets slot size and default overlap. */
  size?: AvatarPixels | AvatarSizeName | undefined;
  /**
   * Horizontal overlap in px; defaults to a quarter of `size`, so each face
   * stays whole enough to recognise (eyes and glasses never collide).
   */
  overlap?: number | undefined;
  /** Max avatars before showing an overflow pill. Omit for no limit. */
  maxVisible?: number | undefined;
  /**
   * How many people the group stands for, when the children are only the
   * first few of a long list: the overflow pill counts the rest. Lets a
   * caller pass just the faces it shows instead of building one per person.
   */
  total?: number | undefined;
  /** Border between stacked faces. Defaults to `2`. */
  ringBorderWidth?: number | undefined;
  /** Theme color token for the ring. Defaults to the canvas, `'background'`. */
  ringColor?: string | undefined;
  /** Custom overflow node; default is `+N` in a matching circle. */
  renderOverflow?: ((hiddenCount: number) => JSX.Element) | undefined;
  children: JSX.Element;
  onClick?: (() => void) | undefined;
  /** Accessible name for the strip when `onClick` is set. */
  'aria-label'?: string | undefined;
  /** DOM `data-*` identifiers (`data-component`, `data-src`, …). */
  dataSet?: ComponentDataSet | undefined;
};

const DEFAULT_RING_WIDTH = 2;
const DEFAULT_RING_COLOR = 'background';
const SLOT_CLASS =
  'box shrink-0 rounded-full border-solid overflow-hidden items-center justify-center';

type RingMetrics = {
  size: number;
  overlap: number;
  ringBorderWidth: number;
  ringColor: string;
};

function slotStyle(metrics: RingMetrics, index: number): JSX.CSSProperties {
  return {
    'margin-left': index === 0 ? '0' : `-${metrics.overlap}px`,
    'z-index': index + 1,
    width: `${metrics.size}px`,
    height: `${metrics.size}px`,
    'border-width': `${metrics.ringBorderWidth}px`,
    'border-color': metrics.ringColor,
  };
}

function DefaultOverflowPill(props: {
  count: number;
  metrics: RingMetrics;
}): JSX.Element {
  const { i18n } = useLingui();
  return (
    <div
      class={`${SLOT_CLASS} bg-border px-1`}
      style={{
        'border-color': props.metrics.ringColor,
        'min-width': `${props.metrics.size}px`,
        height: `${props.metrics.size}px`,
        'border-width': `${props.metrics.ringBorderWidth}px`,
      }}
    >
      <p class="text textFootnote textNumeral text-text whitespace-nowrap">{`+${formatCompactNumber(props.count, i18n().locale)}`}</p>
    </div>
  );
}

function ringMetricsFor(
  props: AvatarGroupProps,
  colors: ReturnType<typeof useThemeTokens>['colors']
): RingMetrics {
  const size = avatarSizePx(props.size);
  const ringToken = props.ringColor ?? DEFAULT_RING_COLOR;
  return {
    size,
    overlap: props.overlap ?? Math.round(size * 0.25),
    ringBorderWidth: props.ringBorderWidth ?? DEFAULT_RING_WIDTH,
    ringColor: resolveColor(ringToken, colors) ?? colorVar('background'),
  };
}

function AvatarOverflow(props: {
  visibleCount: number;
  hiddenCount: number;
  metrics: RingMetrics;
  renderOverflow: AvatarGroupProps['renderOverflow'];
}): JSX.Element {
  return (
    <Show when={props.hiddenCount > 0}>
      <div
        class="box"
        style={{
          'margin-left':
            props.visibleCount === 0 ? '0' : `-${props.metrics.overlap}px`,
          'z-index': props.visibleCount + 2,
        }}
      >
        <Show
          when={props.renderOverflow}
          fallback={
            <DefaultOverflowPill
              count={props.hiddenCount}
              metrics={props.metrics}
            />
          }
        >
          {(render) => render()(props.hiddenCount)}
        </Show>
      </div>
    </Show>
  );
}

/**
 * `AvatarGroup` -- horizontally stacked avatars with overlap (e.g. presence strip).
 *
 * Each face sits in a canvas-colored ring so overlapping circles read as
 * cut-outs, the way the big social apps stack faces. Children are resolved
 * once and sliced by `maxVisible`; the remainder shows as a `+N` disc on the
 * muted plate (or `renderOverflow`), compact from 1,000 (`+12.4K`). With `onClick` the whole strip is one
 * button with the hover / press tint and the focus ring.
 */
export function AvatarGroup(props: AvatarGroupProps): JSX.Element {
  const tokens = useThemeTokens();
  const cue = useUiCue();
  const resolved = resolveChildren(() => props.children);
  const items = createMemo(() =>
    resolved
      .toArray()
      .filter((node) => node !== null && node !== undefined && node !== false)
  );
  const metrics = createMemo(() => ringMetricsFor(props, tokens.colors));
  const visible = createMemo(() =>
    items().slice(0, props.maxVisible ?? items().length)
  );
  const hiddenCount = () =>
    Math.max(0, (props.total ?? items().length) - visible().length);

  const strip = (): JSX.Element => (
    <div
      class="box flex-row items-center"
      {...dataAttrs(
        props.onClick === undefined
          ? { component: 'AvatarGroup', ...props.dataSet }
          : undefined
      )}
    >
      <For each={visible()}>
        {(child, index) => (
          <div class={SLOT_CLASS} style={slotStyle(metrics(), index())}>
            {child}
          </div>
        )}
      </For>
      <AvatarOverflow
        visibleCount={visible().length}
        hiddenCount={hiddenCount()}
        metrics={metrics()}
        renderOverflow={props.renderOverflow}
      />
    </div>
  );

  return (
    <Show when={props.onClick} fallback={strip()}>
      {(onClick) => (
        <SdkButton
          class="clickable clickableTint self-start rounded-full"
          {...dataAttrs({ component: 'AvatarGroup', ...props.dataSet })}
          type="button"
          onClick={() => {
            cue('press');
            onClick()();
          }}
          aria-label={props['aria-label']}
        >
          {strip()}
        </SdkButton>
      )}
    </Show>
  );
}
