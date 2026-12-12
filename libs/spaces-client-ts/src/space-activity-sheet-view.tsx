import { Handles } from '@libs/test-ids-shared-ts/handles';
import { Trans, useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { Button } from '@pkgs/ui-root-client-ts/button';
import type { IconComponent } from '@pkgs/ui-root-client-ts/create-icon';
import { EmptyState } from '@pkgs/ui-root-client-ts/empty-state';
import { HistoryArt } from '@pkgs/ui-root-client-ts/illustration';
import { InlineVirtualList } from '@pkgs/ui-root-client-ts/inline-virtual-list';
import {
  Timeline,
  TimelineDayHeading,
  TimelineEntry,
  type TimelinePlace,
  type TimelineTone,
} from '@pkgs/ui-root-client-ts/list';
import { ResponsiveSurface } from '@pkgs/ui-root-client-ts/responsive-surface';
import { StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { Tabs } from '@pkgs/ui-root-client-ts/tabs';
import type { JSX } from '@solidjs/web';
import { createMemo, Show } from 'solid-js';

export type SpaceActivityFilter = 'all' | 'people' | 'games';

export type SpaceActivityRow = {
  readonly id: string;
  readonly text: string;
  readonly time: string;
  readonly icon: IconComponent;
  readonly tone: TimelineTone;
};

export type SpaceActivityDay = {
  readonly key: string;
  readonly label: string;
  readonly rows: readonly SpaceActivityRow[];
};

export type SpaceActivitySheetViewProps = {
  readonly days: readonly SpaceActivityDay[];
  readonly filter: SpaceActivityFilter;
  readonly onFilter: (filter: SpaceActivityFilter) => void;
  readonly earlier: number;
  readonly onShowEarlier: () => void;
  readonly onClose: () => void;
};

export type SpaceActivityTimelineProps = {
  readonly days: readonly SpaceActivityDay[];
  readonly earlier: number;
  readonly onShowEarlier: () => void;
};

type TimelineRow =
  | {
      readonly kind: 'day';
      readonly key: string;
      readonly label: string;
      readonly leading: boolean;
    }
  | {
      readonly kind: 'entry';
      readonly key: string;
      readonly row: SpaceActivityRow;
      readonly place: TimelinePlace;
    };

function placeIn(index: number, count: number): TimelinePlace {
  if (count === 1) return 'only';
  if (index === 0) return 'first';
  return index === count - 1 ? 'last' : 'middle';
}

export function spaceActivityRows(
  days: readonly SpaceActivityDay[]
): readonly TimelineRow[] {
  const out: TimelineRow[] = [];
  days.forEach((day, dayIndex) => {
    out.push({
      kind: 'day',
      key: `day:${day.key}`,
      label: day.label,
      leading: dayIndex === 0,
    });
    day.rows.forEach((row, index) => {
      out.push({
        kind: 'entry',
        key: `entry:${row.id}`,
        row,
        place: placeIn(index, day.rows.length),
      });
    });
  });
  return out;
}

const DAY_ROW_ESTIMATE = 36;
const ENTRY_ROW_ESTIMATE = 40;

function TimelineRowView(props: { readonly row: TimelineRow }): JSX.Element {
  const row = props.row;
  if (row.kind === 'day') {
    return (
      <TimelineDayHeading
        label={row.label === '' ? undefined : row.label}
        leading={row.leading}
      />
    );
  }
  return (
    <TimelineEntry
      tone={row.row.tone}
      icon={row.row.icon}
      timestamp={row.row.time === '' ? undefined : row.row.time}
      place={row.place}
    >
      {row.row.text}
    </TimelineEntry>
  );
}

/**
 * The space's activity as a dense feed grouped under days, newest first.
 * "Show earlier" grows it a hundred at a time without limit, so only the
 * rows near the viewport are drawn.
 */
export function SpaceActivityTimeline(
  props: SpaceActivityTimelineProps
): JSX.Element {
  const { t } = useLingui();
  const rows = createMemo(() => spaceActivityRows(props.days));
  const estimates = createMemo(() => {
    const list = rows();
    return (index: number): number =>
      list[index]?.kind === 'day' ? DAY_ROW_ESTIMATE : ENTRY_ROW_ESTIMATE;
  });
  return (
    <Show
      when={props.days.length > 0}
      fallback={
        <EmptyState
          icon={HistoryArt}
          variant="compact"
          title={<Trans>Nothing here yet</Trans>}
          body={<Trans>What happens in this space shows up here.</Trans>}
        />
      }
    >
      <StackVertical gap="md">
        <Timeline
          label={t`Everything that has happened in this space`}
          density="compact"
          dataSet={{ testid: Handles.spaceActivityList }}
        >
          <InlineVirtualList
            items={rows()}
            keyExtractor={(row) => row.key}
            estimateSize={estimates()}
            renderItem={(row) => <TimelineRowView row={row} />}
          />
        </Timeline>
        <Show when={props.earlier > 0}>
          <Button
            title={<Trans>Show earlier</Trans>}
            intent="neutral"
            variant="outline"
            onClick={props.onShowEarlier}
            dataSet={{ testid: Handles.spaceActivityEarlier }}
          />
        </Show>
      </StackVertical>
    </Show>
  );
}

/** The sheet that lists what has happened in a space, filtered by kind. */
export function SpaceActivitySheetView(
  props: SpaceActivitySheetViewProps
): JSX.Element {
  const { t } = useLingui();
  return (
    <ResponsiveSurface
      visible
      presentation="responsive"
      title={t`Space activity`}
      size="medium"
      height="stable"
      onClose={props.onClose}
      closeDataSet={{ testid: Handles.spaceActivityClose }}
    >
      <Tabs<SpaceActivityFilter>
        aria-label={t`Show`}
        testId={Handles.spaceActivityFilters}
        variant="pill"
        items={[
          { value: 'all', label: t`All` },
          { value: 'people', label: t`People` },
          { value: 'games', label: t`Games` },
        ]}
        value={props.filter}
        onValueChange={props.onFilter}
      >
        {() => (
          <StackVertical paddingY="md" gap="sm">
            <SpaceActivityTimeline
              days={props.days}
              earlier={props.earlier}
              onShowEarlier={props.onShowEarlier}
            />
          </StackVertical>
        )}
      </Tabs>
    </ResponsiveSurface>
  );
}
