import type { ActivityFeedItem } from '@libs/profile-shared-ts/social-result-queries';
import {
  type ActivityPostKind,
  PROFILE_POST_MAX_LENGTH,
  type VisibilityLevel,
} from '@libs/profile-shared-ts/social-types';
import { Trans, useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { Badge } from '@pkgs/ui-root-client-ts/badge';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { Card } from '@pkgs/ui-root-client-ts/card';
import { EmptyState } from '@pkgs/ui-root-client-ts/empty-state';
import { LockIcon, Trash2Icon } from '@pkgs/ui-root-client-ts/icons';
import { ProfileArt } from '@pkgs/ui-root-client-ts/illustration';
import { InlineVirtualList } from '@pkgs/ui-root-client-ts/inline-virtual-list';
import {
  Timeline,
  TimelineDayHeading,
  TimelineEntry,
  type TimelinePlace,
} from '@pkgs/ui-root-client-ts/list';
import { LoadingState } from '@pkgs/ui-root-client-ts/loading-state';
import { Select } from '@pkgs/ui-root-client-ts/select';
import { StackHorizontal, StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { TextInput } from '@pkgs/ui-root-client-ts/text-input';
import type { JSX } from '@solidjs/web';
import { createMemo, createSignal, Match, Show, Switch } from 'solid-js';
import { type ActivityArt, ActivityClusterBody } from './social-activity-entry';
import {
  type ActivityTimelineRow,
  activityTimelineRows,
  createRowReuse,
} from './social-activity-rows';
import {
  type ActivityCluster,
  formatTimeLabel,
  groupActivityByDay,
  timelineEntryIcon,
} from './social-activity-timeline';

function ComposerControls(props: {
  readonly kind: ActivityPostKind;
  readonly visibility: VisibilityLevel;
  readonly disabled: boolean;
  readonly onKind: (v: ActivityPostKind) => void;
  readonly onVisibility: (v: VisibilityLevel) => void;
  readonly onSubmit: () => void;
}): JSX.Element {
  const { t } = useLingui();
  return (
    <StackHorizontal wrap gap="sm" align="center" justify="between">
      <StackHorizontal wrap gap="sm">
        <Select<ActivityPostKind>
          value={props.kind}
          onValueChange={props.onKind}
          options={[
            { value: 'status', label: t`Status` },
            { value: 'lfg', label: t`Looking for game` },
            { value: 'milestone', label: t`Milestone` },
          ]}
          aria-label={t`Post type`}
        />
        <Select<VisibilityLevel>
          value={props.visibility}
          onValueChange={props.onVisibility}
          options={[
            { value: 'everyone', label: t`Everyone` },
            { value: 'friends', label: t`Friends only` },
          ]}
          aria-label={t`Post visibility`}
        />
      </StackHorizontal>
      <Button
        title={t`Post`}
        intent="primary"
        size="sm"
        disabled={props.disabled}
        onClick={props.onSubmit}
        dataSet={{ testid: 'activity-post-submit' }}
      />
    </StackHorizontal>
  );
}

function ActivityComposer(props: {
  readonly isPosting: boolean;
  readonly onCreatePost: (args: {
    readonly body: string;
    readonly kind: ActivityPostKind;
    readonly visibility: VisibilityLevel;
  }) => Promise<void>;
}): JSX.Element {
  const { t } = useLingui();
  const [body, setBody] = createSignal('');
  const [kind, setKind] = createSignal<ActivityPostKind>('status');
  const [visibility, setVisibility] = createSignal<VisibilityLevel>('everyone');
  const submit = async () => {
    const trimmed = body().trim();
    if (trimmed.length === 0) return;
    await props.onCreatePost({
      body: trimmed,
      kind: kind(),
      visibility: visibility(),
    });
    setBody('');
  };
  return (
    <Card>
      <StackVertical gap="sm">
        <TextInput
          value={body()}
          onChangeText={setBody}
          placeholder={t`Share a status update or look for a game...`}
          maxlength={PROFILE_POST_MAX_LENGTH}
          aria-label={t`Status update`}
          dataSet={{ testid: 'activity-post-input' }}
        />
        <ComposerControls
          kind={kind()}
          visibility={visibility()}
          disabled={props.isPosting || body().trim().length === 0}
          onKind={setKind}
          onVisibility={setVisibility}
          onSubmit={() => void submit()}
        />
      </StackVertical>
    </Card>
  );
}

function PostKindBadge(props: {
  readonly item: ActivityFeedItem;
}): JSX.Element {
  const { t } = useLingui();
  const label = () => {
    if (props.item.postKind === 'lfg') return t`Looking for game`;
    if (props.item.postKind === 'milestone') return t`Milestone`;
    return null;
  };
  return (
    <Show when={label()}>
      {(text) => <Badge label={text()} intent="neutral" size="sm" />}
    </Show>
  );
}

function DeletePostButton(props: {
  readonly item: ActivityFeedItem;
  readonly onDeletePost?: ((id: string) => void) | undefined;
}): JSX.Element {
  const { t } = useLingui();
  return (
    <Show when={props.item.canDelete && props.onDeletePost !== undefined}>
      <Button
        title={t`Delete`}
        size="sm"
        variant="ghost"
        intent="neutral"
        icon={Trash2Icon}
        onClick={() => props.onDeletePost?.(props.item.id)}
      />
    </Show>
  );
}

function ActivityTimelineEntry(props: {
  readonly cluster: ActivityCluster;
  readonly place: TimelinePlace;
  readonly art: ActivityArt;
  readonly onDeletePost?: ((id: string) => void) | undefined;
}): JSX.Element {
  const { i18n } = useLingui();
  const lead = () => props.cluster.lead;
  const timeLabel = () => formatTimeLabel(lead().createdAt, i18n().locale);
  return (
    <TimelineEntry
      icon={timelineEntryIcon(lead())}
      header={
        lead().kind === 'post' ? <PostKindBadge item={lead()} /> : undefined
      }
      timestamp={timeLabel() || undefined}
      emphasized={lead().kind === 'post'}
      place={props.place}
      trailing={
        lead().kind === 'post' ? (
          <DeletePostButton item={lead()} onDeletePost={props.onDeletePost} />
        ) : undefined
      }
      dataSet={{ testid: `activity-entry-${props.cluster.key}` }}
    >
      <ActivityClusterBody cluster={props.cluster} art={props.art} />
    </TimelineEntry>
  );
}

const DAY_ROW_ESTIMATE = 48;
const LEADING_DAY_ROW_ESTIMATE = 28;
const ENTRY_ROW_ESTIMATE = 96;

function rowEstimate(row: ActivityTimelineRow | undefined): number {
  if (row === undefined || row.kind === 'entry') return ENTRY_ROW_ESTIMATE;
  return row.leading ? LEADING_DAY_ROW_ESTIMATE : DAY_ROW_ESTIMATE;
}

function ActivityTimelineList(props: {
  readonly items: readonly ActivityFeedItem[];
  readonly art: ActivityArt;
  readonly onDeletePost?: ((id: string) => void) | undefined;
}): JSX.Element {
  const { t, i18n } = useLingui();
  const reuse = createRowReuse();
  const rows = createMemo(() =>
    reuse(activityTimelineRows(groupActivityByDay(props.items, i18n().locale)))
  );
  const rowEstimates = createMemo(() => {
    const staticRows = rows();
    return (index: number): number => rowEstimate(staticRows[index]);
  });
  return (
    <Timeline label={t`Activity timeline`}>
      <InlineVirtualList
        items={rows()}
        keyExtractor={(row) => row.key}
        estimateSize={rowEstimates()}
        renderItem={(row) =>
          row.kind === 'day' ? (
            <TimelineDayHeading
              label={row.dateLabel || undefined}
              leading={row.leading}
            />
          ) : (
            <ActivityTimelineEntry
              cluster={row.cluster}
              place={row.place}
              art={props.art}
              onDeletePost={props.onDeletePost}
            />
          )
        }
      />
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
            Play matches, complete solo lessons and puzzles, add friends, open
            spaces, or post a status update above.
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
  readonly isPosting: boolean;
  readonly onCreatePost?:
    | ((args: {
        readonly body: string;
        readonly kind: ActivityPostKind;
        readonly visibility: VisibilityLevel;
      }) => Promise<void>)
    | undefined;
  readonly onDeletePost?: ((id: string) => void) | undefined;
  readonly art?: ActivityArt | undefined;
};

export function SocialActivityFeedView(props: FeedViewProps): JSX.Element {
  return (
    <StackVertical gap="md">
      <Show when={props.isOwnProfile && props.onCreatePost !== undefined}>
        <ActivityComposer
          isPosting={props.isPosting}
          onCreatePost={(args) =>
            props.onCreatePost?.(args) ?? Promise.resolve()
          }
        />
      </Show>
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
          <ActivityTimelineList
            items={props.items}
            art={props.art ?? {}}
            onDeletePost={props.onDeletePost}
          />
        </Match>
      </Switch>
    </StackVertical>
  );
}
