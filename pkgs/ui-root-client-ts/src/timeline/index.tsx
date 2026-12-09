import type { ComponentDataSet } from '@pkgs/ui-root-shared-ts/component-id';
import { dataAttrs } from '@pkgs/ui-root-shared-ts/component-id';
import type { JSX } from '@solidjs/web';
import { Show } from 'solid-js';
import type { IconComponent } from '../create-icon/index';
import styles from './timeline.module.css';

export type TimelineTone = 'neutral' | 'brand' | 'success' | 'warning' | 'info';

export type TimelineProps = {
  /** Names the timeline landmark for assistive technology. */
  readonly label: string;
  readonly children: JSX.Element;
  readonly dataSet?: ComponentDataSet | undefined;
};

export type TimelineGroupProps = {
  /** Heading for a chronological bucket (for example, a formatted date). */
  readonly label?: JSX.Element | undefined;
  readonly children: JSX.Element;
  readonly dataSet?: ComponentDataSet | undefined;
};

export type TimelineEntryProps = {
  /** Semantic color tone of the marker node on the timeline spine. */
  readonly tone?: TimelineTone | undefined;
  /** Optional icon inside the circular node; falls back to a solid dot. */
  readonly icon?: IconComponent | undefined;
  /** Leading metadata on the top line (for example, an event badge). */
  readonly header?: JSX.Element | undefined;
  /** Compact time label beside the header. */
  readonly timestamp?: JSX.Element | undefined;
  /** Trailing controls aligned to the end of the header line. */
  readonly trailing?: JSX.Element | undefined;
  /** Main entry content. */
  readonly children: JSX.Element;
  /** Optional compact footer below the body (for example, active reactions). */
  readonly footer?: JSX.Element | undefined;
  /** Gently lifts authored entries in a subtle surface container on the rail. */
  readonly emphasized?: boolean | undefined;
  readonly dataSet?: ComponentDataSet | undefined;
};

/**
 * `Timeline` -- a vertical chronological stream of events grouped under date
 * headings along a continuous rail, keeping automated activity compact while
 * allowing authored moments to stand out gently.
 */
export function Timeline(props: TimelineProps): JSX.Element {
  return (
    <section
      class={styles['timeline']}
      aria-label={props.label}
      {...dataAttrs({ component: 'Timeline', ...props.dataSet })}
    >
      {props.children}
    </section>
  );
}

/** One chronological bucket (typically a single calendar day) on a `Timeline`. */
export function TimelineGroup(props: TimelineGroupProps): JSX.Element {
  return (
    <section
      class={styles['timelineGroup']}
      {...dataAttrs({ component: 'TimelineGroup', ...props.dataSet })}
    >
      <Show when={props.label !== undefined && props.label !== null}>
        <h3 class={`text textSectionLabel ${styles['timelineDateHeading']}`}>
          {props.label}
        </h3>
      </Show>
      <ol class={styles['timelineList']}>{props.children}</ol>
    </section>
  );
}

function TimelineMarker(props: {
  readonly icon?: IconComponent | undefined;
}): JSX.Element {
  return (
    <span class={styles['timelineRail']} aria-hidden="true">
      <span class={styles['timelineNode']}>
        <Show
          when={props.icon}
          keyed
          fallback={<span class={styles['timelineDot']} />}
        >
          {(Icon) => <Icon size="sm" tone="inherit" />}
        </Show>
      </span>
    </span>
  );
}

/** One event row connected to its siblings along the `TimelineGroup` rail. */
export function TimelineEntry(props: TimelineEntryProps): JSX.Element {
  const hasHeader = (): boolean =>
    props.header !== undefined ||
    props.timestamp !== undefined ||
    props.trailing !== undefined;
  return (
    <li
      class={styles['timelineEntry']}
      {...dataAttrs({
        component: 'TimelineEntry',
        tone: props.tone ?? 'neutral',
        ...(props.emphasized === true ? { emphasized: 'true' } : {}),
        ...props.dataSet,
      })}
    >
      <TimelineMarker icon={props.icon} />
      <div class={styles['timelineContent']}>
        <Show when={hasHeader()}>
          <div class={styles['timelineHeader']}>
            <div class={styles['timelineMeta']}>
              {props.header}
              <Show
                when={props.timestamp !== undefined && props.timestamp !== null}
              >
                <span class={styles['timelineTimestamp']}>
                  {props.timestamp}
                </span>
              </Show>
            </div>
            <Show when={props.trailing}>
              <div class={styles['timelineTrailing']}>{props.trailing}</div>
            </Show>
          </div>
        </Show>
        <div class={styles['timelineBody']}>{props.children}</div>
        <Show when={props.footer}>
          <div class={styles['timelineFooter']}>{props.footer}</div>
        </Show>
      </div>
    </li>
  );
}
