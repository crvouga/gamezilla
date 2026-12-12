import type { ComponentDataSet } from '@pkgs/ui-root-shared-ts/component-id';
import { dataAttrs } from '@pkgs/ui-root-shared-ts/component-id';
import type { JSX } from '@solidjs/web';
import {
  SegmentedControl as SdkSegmentedControl,
  SegmentedControlItem,
} from '@ui-sdk/solid/segmented-control';
import { For, Show } from 'solid-js';
import { useUiCue } from '../theme-context/index';

export type Segment<K extends string = string> = {
  key: K;
  label: string;
  disabled?: boolean;
};

export type SegmentedControlProps<K extends string = string> = {
  segments: readonly Segment<K>[];
  selected: K;
  onSelect: (key: K) => void;
  disabled?: boolean | undefined;
  /** Accessible name for the group. */
  'aria-label'?: string | undefined;
  /** DOM `data-*` identifiers (`data-component`, `data-src`, …). */
  dataSet?: ComponentDataSet | undefined;
};

const CONTAINER_PADDING = 4;
const SEGMENT_GAP = 4;

export function segmentIndicatorCss(
  index: number,
  count: number
): { width: string; left: string; transform: string } {
  const gaps = Math.max(0, count - 1) * SEGMENT_GAP;
  const width = `calc((100% - ${CONTAINER_PADDING * 2}px - ${gaps}px) / ${count})`;
  const left = `${CONTAINER_PADDING}px`;
  const transform = `translateX(calc(${index} * (100% + ${SEGMENT_GAP}px)))`;
  return { width, left, transform };
}

export function segmentTestId(
  groupTestId: string | undefined,
  key: string
): string | undefined {
  return groupTestId === undefined ? undefined : `${groupTestId}-${key}`;
}

function SegmentButton<K extends string>(props: {
  segment: Segment<K>;
  isActive: boolean;
  disabled: boolean;
  groupTestId: string | undefined;
}): JSX.Element {
  return (
    <SegmentedControlItem
      class={[
        'clickable segment hitTarget rounded-sm flex-1 items-center justify-center min-h-9 px-3 bg-transparent relative z-1',
        {
          clickableTint: !props.isActive && !props.disabled,
          'opacity-disabled': props.segment.disabled === true,
        },
      ]}
      data-component="Segment"
      data-key={props.segment.key}
      data-testid={segmentTestId(props.groupTestId, props.segment.key)}
      value={props.segment.key}
      disabled={props.disabled}
    >
      <span
        class={[
          'text textBodyBold whitespace-nowrap',
          {
            'text-text': props.isActive,
            'text-text-secondary': !props.isActive,
          },
        ]}
      >
        {props.segment.label}
      </span>
    </SegmentedControlItem>
  );
}

/**
 * `SegmentedControl` -- horizontal tab-like mode switcher.
 *
 * A row of segments (`role="radiogroup"` / `role="radio"`); exactly one is
 * selected at a time. The track is a muted well with a 4px inset; the
 * selected segment is a raised neutral pill with an ink label, the others
 * secondary ink. The indicator is sized as a fraction of the track
 * (`width: calc(100% / n)`, translated by index), so it needs no
 * measurement, and springs across in 200ms (`skin.css` `.segmentIndicator`;
 * reduced motion snaps it). Each segment is 36px tall with a 44px hit area that
 * reaches the track edge. Unselected segments take the hover / press tint;
 * every segment shows the focus ring; `disabled` fades the whole control.
 *
 * Keyboard: the group is one tab stop (the selected segment); the arrow
 * keys move to the next or previous segment, wrapping, and select it.
 *
 * @example
 * ```tsx
 * <SegmentedControl
 *   segments={[
 *     { key: 'harness', label: 'Harness' },
 *     { key: 'docs', label: 'Docs' },
 *   ]}
 *   selected="harness"
 *   onSelect={setMode}
 * />
 * ```
 */
export function SegmentedControl<K extends string = string>(
  props: SegmentedControlProps<K>
): JSX.Element {
  const cue = useUiCue();
  const selectedIndex = (): number =>
    Math.max(
      0,
      props.segments.findIndex((s) => s.key === props.selected)
    );
  const indicator = () =>
    segmentIndicatorCss(selectedIndex(), props.segments.length);
  return (
    <SdkSegmentedControl<K>
      class={[
        'box wellTrack flex-row p-1 gap-1 rounded-control bg-surface-muted relative',
        { 'opacity-disabled': props.disabled === true },
      ]}
      {...dataAttrs({ component: 'SegmentedControl', ...props.dataSet })}
      value={props.selected}
      onValueChange={(value) => {
        if (value === null) return;
        cue('pick');
        props.onSelect(value);
      }}
      disabled={props.disabled === true}
      aria-label={props['aria-label']}
      aria-disabled={props.disabled === true ? 'true' : undefined}
    >
      <Show when={props.segments.length > 0}>
        <div
          class="box segmentIndicator absolute top-1 bottom-1 rounded-sm bg-surface-overlay pointer-events-none"
          data-component="SegmentIndicator"
          style={{
            left: indicator().left,
            width: indicator().width,
            transform: indicator().transform,
          }}
          aria-hidden="true"
        />
      </Show>
      <For each={props.segments}>
        {(seg) => (
          <SegmentButton
            segment={seg}
            isActive={seg.key === props.selected}
            disabled={props.disabled === true || seg.disabled === true}
            groupTestId={props.dataSet?.['testid']}
          />
        )}
      </For>
    </SdkSegmentedControl>
  );
}
