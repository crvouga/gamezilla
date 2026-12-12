import type { ActivityFeedItem } from '@libs/profile-shared-ts/social-result-queries';
import { Trans, useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { EmptyState } from '@pkgs/ui-root-client-ts/empty-state';
import { LockIcon } from '@pkgs/ui-root-client-ts/icons';
import { ProfileArt } from '@pkgs/ui-root-client-ts/illustration';
import {
  Timeline,
  TimelineEntry,
  TimelineGroup,
} from '@pkgs/ui-root-client-ts/list';
import { LoadingState } from '@pkgs/ui-root-client-ts/loading-state';
import { StackVertical } from '@pkgs/ui-root-client-ts/stack';
import type { JSX } from '@solidjs/web';
import { createMemo, For, Match, Switch } from 'solid-js';
import { type ActivityArt, ActivityClusterBody } from './social-activity-entry';
import {
  type ActivityCluster,
  formatTimeLabel,
  groupActivityByDay,
  timelineEntryIcon,
} from './social-activity-timeline';

function ActivityTimelineEntry(props: {
  readonly cluster: ActivityCluster;
  readonly art: ActivityArt;
}): JSX.Element {
  const { i18n } = useLingui();
  const lead = () => props.cluster.lead;
  const timeLabel = () => formatTimeLabel(lead().createdAt, i18n().locale);
  return (
    <TimelineEntry
      icon={timelineEntryIcon(lead())}
      timestamp={timeLabel() || undefined}
      dataSet={{ testid: `activity-entry-${props.cluster.key}` }}
    >
      <ActivityClusterBody cluster={props.cluster} art={props.art} />
    </TimelineEntry>
  );
}

function ActivityTimelineList(props: {
  readonly items: readonly ActivityFeedItem[];
  readonly art: ActivityArt;
}): JSX.Element {
  const { t, i18n } = useLingui();
  const groups = createMemo(() =>
    groupActivityByDay(props.items, i18n().locale)
  );
  return (
    <Timeline label={t`Activity timeline`}>
      <For each={groups()}>
        {(group) => (
          <TimelineGroup label={group.dateLabel || undefined}>
            <For each={group.clusters}>
              {(cluster) => (
                <ActivityTimelineEntry cluster={cluster} art={props.art} />
              )}
            </For>
          </TimelineGroup>
        )}
      </For>
    </Timeline>
  );
}

function ActivityEmptyState(props: {
  readonly isOwnProfile: boolean;
}): JSX.Element {
  return (
    <EmptyState
      variant="compact"
      icon={ProfileArt}
      title={<Trans>No activity yet</Trans>}
      body={
        props.isOwnProfile ? (
          <Trans>
            Play matches, complete solo lessons and puzzles, add friends or open
            spaces.
          </Trans>
        ) : (
          <Trans>Recent activity will show up here.</Trans>
        )
      }
    />
  );
}

type FeedViewProps = {
  readonly isOwnProfile: boolean;
  readonly loading: boolean;
  readonly restricted: boolean;
  readonly items: readonly ActivityFeedItem[];
  readonly art?: ActivityArt | undefined;
};

export function SocialActivityFeedView(props: FeedViewProps): JSX.Element {
  return (
    <StackVertical gap="md">
      <Switch>
        <Match when={props.loading}>
          <LoadingState variant="compact" />
        </Match>
        <Match when={props.restricted}>
          <EmptyState
            variant="compact"
            icon={LockIcon}
            title={<Trans>Activity is private</Trans>}
            body={
              <Trans>
                This person restricts who can see their activity feed.
              </Trans>
            }
          />
        </Match>
        <Match when={props.items.length === 0}>
          <ActivityEmptyState isOwnProfile={props.isOwnProfile} />
        </Match>
        <Match when={props.items.length > 0}>
          <ActivityTimelineList items={props.items} art={props.art ?? {}} />
        </Match>
      </Switch>
    </StackVertical>
  );
}
