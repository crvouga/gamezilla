import { Handles } from '@libs/test-ids-shared-ts/handles';
import { Trans, useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { Button } from '@pkgs/ui-root-client-ts/button';
import type { IconComponent } from '@pkgs/ui-root-client-ts/create-icon';
import { EmptyState } from '@pkgs/ui-root-client-ts/empty-state';
import { HistoryArt } from '@pkgs/ui-root-client-ts/illustration';
import {
  Timeline,
  TimelineEntry,
  TimelineGroup,
  type TimelineTone,
} from '@pkgs/ui-root-client-ts/list';
import { ResponsiveSurface } from '@pkgs/ui-root-client-ts/responsive-surface';
import { StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { Tabs } from '@pkgs/ui-root-client-ts/tabs';
import type { JSX } from '@solidjs/web';
import { For, Show } from 'solid-js';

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

/** The space's activity as a dense feed grouped under days, newest first. */
export function SpaceActivityTimeline(
  props: SpaceActivityTimelineProps
): JSX.Element {
  const { t } = useLingui();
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
          <For each={props.days}>
            {(day) => (
              <TimelineGroup label={day.label === '' ? undefined : day.label}>
                <For each={day.rows}>
                  {(row) => (
                    <TimelineEntry
                      tone={row.tone}
                      icon={row.icon}
                      timestamp={row.time === '' ? undefined : row.time}
                    >
                      {row.text}
                    </TimelineEntry>
                  )}
                </For>
              </TimelineGroup>
            )}
          </For>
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
