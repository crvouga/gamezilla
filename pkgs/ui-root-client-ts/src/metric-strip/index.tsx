import type { ComponentDataSet } from '@pkgs/ui-root-shared-ts/component-id';
import { dataAttrs } from '@pkgs/ui-root-shared-ts/component-id';
import type { JSX } from '@solidjs/web';
import { For } from 'solid-js';

export type SummaryMetric = {
  readonly label: JSX.Element;
  readonly value: JSX.Element;
  readonly detail?: JSX.Element;
  readonly testId?: string | undefined;
};
export type MetricStripProps = {
  readonly metrics: readonly SummaryMetric[];
  readonly 'aria-label': string;
  readonly dataSet?: ComponentDataSet;
  /** `md` fits two tiles across a phone, for longer captions; default `sm`. */
  readonly tileMinWidth?: 'sm' | 'md' | undefined;
};

const TILE_MIN_WIDTH = { sm: '104px', md: '152px' } as const;

/**
 * A row of equal stat tiles, wrapping when they no longer fit: a caption,
 * the number in the `stat` role, and an optional footnote. Values retain their units and never imply a verdict;
 * a count that can pass 1,000 is passed compact (`formatCompactNumber`).
 */
export function MetricStrip(props: MetricStripProps): JSX.Element {
  return (
    <dl
      aria-label={props['aria-label']}
      class="grid m-0 gap-2"
      style={{
        'grid-template-columns': `repeat(auto-fit, minmax(${TILE_MIN_WIDTH[props.tileMinWidth ?? 'sm']}, 1fr))`,
      }}
      {...dataAttrs({ component: 'MetricStrip', ...props.dataSet })}
    >
      <For each={props.metrics}>
        {(metric) => (
          <div
            class="grid grid-rows-subgrid row-span-3 gap-1 min-w-0 rounded-card bg-surface px-3 py-3"
            data-testid={metric.testId}
          >
            <dt class="text textCaption line-clamp-2">{metric.label}</dt>
            <dd class="text textStat m-0">{metric.value}</dd>
            <dd class="text textFootnote m-0">{metric.detail}</dd>
          </div>
        )}
      </For>
    </dl>
  );
}
