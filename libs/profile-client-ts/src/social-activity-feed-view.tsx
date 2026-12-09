import type { ActivityFeedItem } from '@libs/profile-shared-ts/social-result-queries';
import {
  type ActivityPostKind,
  PROFILE_POST_MAX_LENGTH,
  type ReactionEmoji,
  type VisibilityLevel,
} from '@libs/profile-shared-ts/social-types';
import { Trans, useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { Badge } from '@pkgs/ui-root-client-ts/badge';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { Card } from '@pkgs/ui-root-client-ts/card';
import { EmptyState } from '@pkgs/ui-root-client-ts/empty-state';
import { LockIcon, Trash2Icon } from '@pkgs/ui-root-client-ts/icons';
import { ProfileArt } from '@pkgs/ui-root-client-ts/illustration';
import { LoadingState } from '@pkgs/ui-root-client-ts/loading-state';
import { Select } from '@pkgs/ui-root-client-ts/select';
import { StackHorizontal, StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { P } from '@pkgs/ui-root-client-ts/text';
import { TextInput } from '@pkgs/ui-root-client-ts/text-input';
import { TextLink } from '@pkgs/ui-root-client-ts/text-link';
import {
  Timeline,
  TimelineEntry,
  TimelineGroup,
} from '@pkgs/ui-root-client-ts/timeline';
import type { JSX } from '@solidjs/web';
import { createMemo, createSignal, For, Match, Show, Switch } from 'solid-js';
import {
  ActiveReactionsRow,
  ActivityReactionPicker,
  activeReactionsFor,
} from './social-activity-reactions';
import {
  formatTimeLabel,
  groupActivityByDay,
  timelineEntryIcon,
  timelineEntryTone,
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

function formatSlugLabel(slug: string | null): string | null {
  if (slug === null) return null;
  const spaced = slug.replace(/[-_]+/g, ' ').trim();
  if (spaced.length === 0) return null;
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

function ActivityKindBadge(props: {
  readonly item: ActivityFeedItem;
}): JSX.Element {
  const { t } = useLingui();
  const postLabel = () => {
    if (props.item.postKind === 'lfg') return t`Looking for game`;
    if (props.item.postKind === 'milestone') return t`Milestone`;
    return t`Status`;
  };
  const matchLabel = () => {
    if (props.item.matchResult === 'won') return t`Won a match`;
    if (props.item.matchResult === 'draw') return t`Drew a match`;
    return t`Played a match`;
  };
  return (
    <Switch>
      <Match when={props.item.kind === 'post'}>
        <Badge label={postLabel()} intent="info" size="sm" />
      </Match>
      <Match when={props.item.kind === 'match'}>
        <Badge
          label={matchLabel()}
          intent={props.item.matchResult === 'won' ? 'success' : 'neutral'}
          size="sm"
        />
      </Match>
      <Match when={props.item.kind === 'friendship'}>
        <Badge label={t`New friend`} intent="neutral" size="sm" />
      </Match>
      <Match when={props.item.kind === 'space'}>
        <Badge label={t`Hosted a space`} intent="neutral" size="sm" />
      </Match>
      <Match when={props.item.kind === 'space_joined'}>
        <Badge label={t`Joined a space`} intent="neutral" size="sm" />
      </Match>
      <Match when={props.item.kind === 'lesson'}>
        <Badge label={t`Lesson completed`} intent="success" size="sm" />
      </Match>
      <Match when={props.item.kind === 'puzzle'}>
        <Badge label={t`Solved a puzzle`} intent="success" size="sm" />
      </Match>
      <Match when={props.item.kind === 'publication'}>
        <Badge label={t`Published a puzzle`} intent="info" size="sm" />
      </Match>
      <Match when={props.item.kind === 'joined'}>
        <Badge label={t`Joined`} intent="info" size="sm" />
      </Match>
    </Switch>
  );
}

function LessonActivityText(props: {
  readonly item: ActivityFeedItem;
}): JSX.Element {
  const { t } = useLingui();
  const text = () => {
    const game = formatSlugLabel(props.item.gameId);
    const lesson = formatSlugLabel(props.item.body);
    if (lesson !== null && game !== null) {
      return t`Completed the ${lesson} lesson in ${game}.`;
    }
    if (game !== null) return t`Completed a ${game} lesson.`;
    return t`Completed a solo lesson.`;
  };
  return <P variant="body">{text()}</P>;
}

function PublicationActivityText(props: {
  readonly item: ActivityFeedItem;
}): JSX.Element {
  const { t } = useLingui();
  const text = () => {
    const game = formatSlugLabel(props.item.gameId);
    const title = props.item.body;
    if (title !== null && game !== null) {
      return t`Published ${title} in ${game}.`;
    }
    if (title !== null) return t`Published ${title}.`;
    if (game !== null) return t`Published a ${game} puzzle.`;
    return t`Published a puzzle.`;
  };
  return <P variant="body">{text()}</P>;
}

function PuzzleActivityText(props: {
  readonly item: ActivityFeedItem;
}): JSX.Element {
  const { t } = useLingui();
  const text = () => {
    const game = formatSlugLabel(props.item.gameId);
    const title = props.item.body;
    if (title !== null && game !== null) return t`Solved ${title} in ${game}.`;
    if (title !== null) return t`Solved ${title}.`;
    if (game !== null) return t`Solved a ${game} puzzle.`;
    return t`Solved a solo puzzle.`;
  };
  return <P variant="body">{text()}</P>;
}

function SoloActivityText(props: {
  readonly item: ActivityFeedItem;
}): JSX.Element {
  return (
    <Switch>
      <Match when={props.item.kind === 'lesson'}>
        <LessonActivityText item={props.item} />
      </Match>
      <Match when={props.item.kind === 'publication'}>
        <PublicationActivityText item={props.item} />
      </Match>
      <Match when={props.item.kind === 'puzzle'}>
        <PuzzleActivityText item={props.item} />
      </Match>
    </Switch>
  );
}

function SpaceActivityBody(props: {
  readonly item: ActivityFeedItem;
  readonly joined: boolean;
}): JSX.Element {
  const { t } = useLingui();
  return (
    <P variant="body">
      {props.joined ? <Trans>Joined space</Trans> : <Trans>Opened space</Trans>}{' '}
      <Show when={props.item.spaceId} fallback={props.item.spaceTitle ?? ''}>
        {(sid) => (
          <TextLink href={`/space/${sid()}`}>
            {props.item.spaceTitle ?? t`Space`}
          </TextLink>
        )}
      </Show>
    </P>
  );
}

function ActivityBody(props: { readonly item: ActivityFeedItem }): JSX.Element {
  const { t } = useLingui();
  return (
    <Switch>
      <Match when={props.item.kind === 'post'}>
        <P variant="body">{props.item.body ?? ''}</P>
      </Match>
      <Match when={props.item.kind === 'friendship'}>
        <P variant="body">
          <Trans>Became friends with</Trans>{' '}
          <Show
            when={props.item.relatedUserId}
            fallback={props.item.relatedUsername ?? t`a player`}
          >
            {(uid) => (
              <TextLink href={`/profile/user/${uid()}`}>
                {props.item.relatedUsername ?? uid()}
              </TextLink>
            )}
          </Show>
        </P>
      </Match>
      <Match
        when={props.item.kind === 'space' || props.item.kind === 'space_joined'}
      >
        <SpaceActivityBody
          item={props.item}
          joined={props.item.kind === 'space_joined'}
        />
      </Match>
      <Match when={props.item.kind === 'match'}>
        <P variant="body">
          {props.item.matchResult === 'won' ? (
            <Trans>Finished a match with a win.</Trans>
          ) : props.item.matchResult === 'draw' ? (
            <Trans>Finished a match in a draw.</Trans>
          ) : (
            <Trans>Completed a multiplayer match.</Trans>
          )}
        </P>
      </Match>
      <Match
        when={
          props.item.kind === 'lesson' ||
          props.item.kind === 'puzzle' ||
          props.item.kind === 'publication'
        }
      >
        <SoloActivityText item={props.item} />
      </Match>
      <Match when={props.item.kind === 'joined'}>
        <P variant="body">
          <Trans>Joined the community.</Trans>
        </P>
      </Match>
    </Switch>
  );
}

function ActivityEntryActions(props: {
  readonly item: ActivityFeedItem;
  readonly ownerId: string;
  readonly onDeletePost?: ((id: string) => void) | undefined;
  readonly onToggleReaction: (
    targetKey: string,
    targetOwnerId: string,
    emoji: ReactionEmoji
  ) => void;
}): JSX.Element {
  const { t } = useLingui();
  return (
    <>
      <ActivityReactionPicker
        item={props.item}
        ownerId={props.ownerId}
        onToggleReaction={props.onToggleReaction}
      />
      <Show when={props.item.canDelete && props.onDeletePost !== undefined}>
        <Button
          title={t`Delete`}
          size="sm"
          variant="ghost"
          intent="danger"
          icon={Trash2Icon}
          onClick={() => props.onDeletePost?.(props.item.id)}
        />
      </Show>
    </>
  );
}

function ActivityTimelineEntry(props: {
  readonly item: ActivityFeedItem;
  readonly ownerId: string;
  readonly onDeletePost?: ((id: string) => void) | undefined;
  readonly onToggleReaction: (
    targetKey: string,
    targetOwnerId: string,
    emoji: ReactionEmoji
  ) => void;
}): JSX.Element {
  const { i18n } = useLingui();
  const timeLabel = () => formatTimeLabel(props.item.createdAt, i18n().locale);
  const activeEmojis = () => activeReactionsFor(props.item);
  return (
    <TimelineEntry
      tone={timelineEntryTone(props.item)}
      icon={timelineEntryIcon(props.item)}
      header={<ActivityKindBadge item={props.item} />}
      timestamp={timeLabel() || undefined}
      emphasized={props.item.kind === 'post'}
      trailing={
        <ActivityEntryActions
          item={props.item}
          ownerId={props.ownerId}
          onDeletePost={props.onDeletePost}
          onToggleReaction={props.onToggleReaction}
        />
      }
      footer={
        activeEmojis().length > 0 ? (
          <ActiveReactionsRow
            item={props.item}
            ownerId={props.ownerId}
            activeEmojis={activeEmojis()}
            onToggleReaction={props.onToggleReaction}
          />
        ) : undefined
      }
    >
      <ActivityBody item={props.item} />
    </TimelineEntry>
  );
}

function ActivityTimelineList(props: {
  readonly items: readonly ActivityFeedItem[];
  readonly ownerId: string;
  readonly onDeletePost?: ((id: string) => void) | undefined;
  readonly onToggleReaction: (
    targetKey: string,
    targetOwnerId: string,
    emoji: ReactionEmoji
  ) => void;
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
            <For each={group.items}>
              {(item) => (
                <ActivityTimelineEntry
                  item={item}
                  ownerId={props.ownerId}
                  onDeletePost={props.onDeletePost}
                  onToggleReaction={props.onToggleReaction}
                />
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
  readonly ownerId: string;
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
  readonly onToggleReaction: (
    targetKey: string,
    targetOwnerId: string,
    emoji: ReactionEmoji
  ) => void;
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
            ownerId={props.ownerId}
            onDeletePost={props.onDeletePost}
            onToggleReaction={props.onToggleReaction}
          />
        </Match>
      </Switch>
    </StackVertical>
  );
}
