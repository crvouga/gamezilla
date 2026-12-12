import type { ComponentDataSet } from '@pkgs/ui-root-shared-ts/component-id';
import { dataAttrs } from '@pkgs/ui-root-shared-ts/component-id';
import type { JSX } from '@solidjs/web';
import { Button as SdkButton } from '@ui-sdk/solid/button';
import { createMemo, For, children as resolveChildren, Show } from 'solid-js';
import styles from '../../timeline.module.css';
import type { IconComponent } from '../create-icon/index';
import { useUiCue } from '../theme-context/index';

export type ListProps = {
  children: JSX.Element;
  /** Show hairline separators between items. Defaults to true. */
  separator?: boolean | undefined;
  /** DOM `data-*` identifiers (`data-component`, `data-src`, …). */
  dataSet?: ComponentDataSet | undefined;
};

/**
 * `List` / `ListItem` -- structured list with leading, trailing, and separator support.
 *
 * `List` renders a `<ul>` panel (the same raised `.panel` as `MenuList`);
 * every resolved child is wrapped in an `<li>`, with hairlines between items
 * that start at the item's text column. A `ListItem` is at least 56px tall;
 * its title is one line and its subtitle two, each ending in an ellipsis.
 * It becomes a clickable `<button>` when `onClick` is set so hover / press
 * feedback and keyboard focus come for free. Pass `selected` to render the
 * row with a `tintSubtle` fill.
 *
 * @example
 * ```tsx
 * <List>
 *   <ListItem title="Profile" subtitle="Edit your info" onClick={goProfile} />
 *   <ListItem title="Settings" trailing={<ChevronRightIcon />} onClick={goSettings} />
 * </List>
 * ```
 */
export function List(props: ListProps): JSX.Element {
  const resolved = resolveChildren(() => props.children);
  const items = createMemo(() =>
    resolved
      .toArray()
      .filter((node) => node !== null && node !== undefined && node !== false)
  );
  return (
    <ul
      class={[
        'panel m-0 p-0 list-none',
        { panelPlain: props.separator === false },
      ]}
      {...dataAttrs({ component: 'List', ...props.dataSet })}
    >
      <For each={items()}>{(child) => <li class="panelItem">{child}</li>}</For>
    </ul>
  );
}

export type ListItemProps = {
  title: JSX.Element;
  subtitle?: JSX.Element | undefined;
  /** Rendered at the start (left). */
  leading?: JSX.Element | undefined;
  /** Rendered at the end (right). */
  trailing?: JSX.Element | undefined;
  /** Render with a `tintSubtle` background to indicate current selection. */
  selected?: boolean | undefined;
  onClick?: (() => void) | undefined;
  /** DOM `data-*` identifiers (`data-component`, `data-src`, …). */
  dataSet?: ComponentDataSet | undefined;
};

function ListItemContent(props: {
  title: JSX.Element;
  subtitle: JSX.Element | undefined;
  leading: JSX.Element | undefined;
  trailing: JSX.Element | undefined;
}): JSX.Element {
  return (
    <div class="box flex-row items-stretch pl-4 min-h-14">
      <Show when={props.leading}>
        <div class="box items-center justify-center shrink-0 py-3 pr-3">
          {props.leading}
        </div>
      </Show>
      <div class="panelRule box flex-1 min-w-0 flex-row items-center gap-3 py-3 pr-4">
        <div class="box flex-1 min-w-0 items-start">
          <p class="text textLabel line-clamp-1 max-w-full">{props.title}</p>
          <Show when={props.subtitle}>
            <p class="text textCaption line-clamp-2 max-w-full">
              {props.subtitle}
            </p>
          </Show>
        </div>
        {props.trailing}
      </div>
    </div>
  );
}

function selectedClass(selected: boolean): string {
  return selected ? 'bg-tint-subtle' : '';
}

export function ListItem(props: ListItemProps): JSX.Element {
  const cue = useUiCue();
  const content = (): JSX.Element => (
    <ListItemContent
      title={props.title}
      subtitle={props.subtitle}
      leading={props.leading}
      trailing={props.trailing}
    />
  );
  return (
    <Show
      when={props.onClick}
      fallback={
        <div
          class={`box ${selectedClass(props.selected === true)}`}
          {...dataAttrs({ component: 'ListItem', ...props.dataSet })}
          aria-selected={props.selected === true ? 'true' : undefined}
        >
          {content()}
        </div>
      }
    >
      {(onClick) => (
        <SdkButton
          class={`clickable clickableTint items-stretch w-full ${selectedClass(props.selected === true)}`}
          {...dataAttrs({ component: 'ListItem', ...props.dataSet })}
          type="button"
          onClick={() => {
            cue('press');
            onClick()();
          }}
          aria-pressed={props.selected === true ? 'true' : undefined}
        >
          {content()}
        </SdkButton>
      )}
    </Show>
  );
}

export type TimelineTone = 'neutral' | 'brand' | 'success' | 'warning' | 'info';

export type TimelineDensity = 'comfortable' | 'compact';

export type TimelineProps = {
  /** Names the timeline landmark for assistive technology. */
  readonly label: string;
  /** `compact` drops the rail and sets each entry on one feed row. */
  readonly density?: TimelineDensity | undefined;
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
  /**
   * Where the entry sits in its day when the timeline is drawn one row at a
   * time (a virtualized list) instead of inside a `TimelineGroup`: the rail
   * stops above the first entry and below the last. The entry then draws as
   * a plain block, since its row is the list item.
   */
  readonly place?: TimelinePlace | undefined;
  readonly dataSet?: ComponentDataSet | undefined;
};

export type TimelinePlace = 'first' | 'middle' | 'last' | 'only';

export type TimelineDayHeadingProps = {
  /** The day's heading; nothing is drawn but the spacing when absent. */
  readonly label?: JSX.Element | undefined;
  /** The first day on the timeline, with no gap above it. */
  readonly leading: boolean;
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
      {...dataAttrs({
        component: 'Timeline',
        density: props.density ?? 'comfortable',
        ...props.dataSet,
      })}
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

function TimelineEntryContent(props: TimelineEntryProps): JSX.Element {
  const hasHeader = (): boolean =>
    props.header !== undefined ||
    props.timestamp !== undefined ||
    props.trailing !== undefined;
  return (
    <>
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
    </>
  );
}

/**
 * One event row connected to its siblings along the `TimelineGroup` rail,
 * or, given a `place`, one row of a virtualized timeline.
 */
export function TimelineEntry(props: TimelineEntryProps): JSX.Element {
  const attrs = () =>
    dataAttrs({
      component: 'TimelineEntry',
      tone: props.tone ?? 'neutral',
      ...(props.emphasized === true ? { emphasized: 'true' } : {}),
      ...(props.place === undefined ? {} : { place: props.place }),
      ...props.dataSet,
    });
  return (
    <Show
      when={props.place === undefined}
      fallback={
        <div class={styles['timelineEntry']} {...attrs()}>
          <TimelineEntryContent {...props} />
        </div>
      }
    >
      <li class={styles['timelineEntry']} {...attrs()}>
        <TimelineEntryContent {...props} />
      </li>
    </Show>
  );
}

/**
 * A day's heading on a timeline drawn one row at a time (a virtualized
 * list): the same heading and spacing a `TimelineGroup` gives its day.
 */
export function TimelineDayHeading(
  props: TimelineDayHeadingProps
): JSX.Element {
  return (
    <div
      class={styles['timelineDayRow']}
      {...dataAttrs({
        component: 'TimelineDayHeading',
        ...(props.leading ? { leading: 'true' } : {}),
        ...props.dataSet,
      })}
    >
      <Show when={props.label !== undefined && props.label !== null}>
        <h3 class={`text textSectionLabel ${styles['timelineDateHeading']}`}>
          {props.label}
        </h3>
      </Show>
    </div>
  );
}
