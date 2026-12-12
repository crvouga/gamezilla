import { useCan } from '@libs/permissions-client-ts/use-can';
import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import { parseAvatarConfig } from '@libs/profile-shared-ts/avatar-config';
import type {
  UserFriendEntry,
  UserFriendsListResult,
  UserProfileViewResult,
} from '@libs/profile-shared-ts/social-result-queries';
import { Trans, useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { queryRegion } from '@pkgs/sync-engine-client-ts/query-region';
import { useRouter } from '@pkgs/ui-root-client-ts/app-router';
import { Badge } from '@pkgs/ui-root-client-ts/badge';
import { EmptyState } from '@pkgs/ui-root-client-ts/empty-state';
import { LockIcon } from '@pkgs/ui-root-client-ts/icons';
import {
  FriendsArt,
  MatchmakingArt,
} from '@pkgs/ui-root-client-ts/illustration';
import { InlineVirtualList } from '@pkgs/ui-root-client-ts/inline-virtual-list';
import { LoadingState } from '@pkgs/ui-root-client-ts/loading-state';
import { MenuRow } from '@pkgs/ui-root-client-ts/menu-row';
import { MenuSection } from '@pkgs/ui-root-client-ts/menu-section';
import { MetricStrip } from '@pkgs/ui-root-client-ts/metric-strip';
import { StackHorizontal, StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { type TabItem, Tabs } from '@pkgs/ui-root-client-ts/tabs';
import type { JSX } from '@solidjs/web';
import { createMemo, Match, Show, Switch } from 'solid-js';
import { DeviceAvatar } from './device-avatar';
import { NO_MATCHES_YET, profileWinRate } from './profile-bio-meta-view';
import { useProfileScreenSlots } from './profile-screen-slots';
import { SocialActivityFeedView } from './social-activity-feed-view';
import { useUserActivityFeed, useUserFriendsList } from './use-social-profile';
import { UserProfileAvatar } from './user-profile-avatar';

export type ProfileTabKey = 'activity' | 'friends' | 'matches' | 'stats';

const FRIEND_ROW_ESTIMATE = 60;

function FriendRow(props: { readonly friend: UserFriendEntry }): JSX.Element {
  const { t } = useLingui();
  const router = useRouter();
  return (
    <MenuRow
      title={
        props.friend.username === null
          ? props.friend.userId
          : `@${props.friend.username}`
      }
      caption={
        props.friend.displayName ??
        (props.friend.isMutual ? t`Mutual friend` : undefined)
      }
      leading={
        <DeviceAvatar
          avatarConfig={parseAvatarConfig(props.friend.avatarConfig)}
          seedFallback={props.friend.userId}
          name={props.friend.displayName ?? props.friend.username}
          size="sm"
        />
      }
      trailing={
        <Show when={props.friend.isMutual}>
          <Badge label={t`Mutual`} intent="info" size="sm" />
        </Show>
      }
      onClick={() => router.push(`/profile/user/${props.friend.userId}`)}
    />
  );
}

/**
 * The profile's friends as one titled panel of rows. A friends list runs to
 * a hundred people, so only the rows near the viewport are drawn.
 */
export function FriendsRowsSection(props: {
  readonly friends: readonly UserFriendEntry[];
}): JSX.Element {
  return (
    <MenuSection
      title={<Trans>Friends</Trans>}
      ownPanel
      dataSet={{ component: 'FriendsRowsSection' }}
    >
      <InlineVirtualList
        items={props.friends}
        keyExtractor={(friend) => friend.userId}
        estimateSize={FRIEND_ROW_ESTIMATE}
        panel
        renderItem={(friend) => <FriendRow friend={friend} />}
      />
    </MenuSection>
  );
}

export type FriendsTabViewProps = {
  /** The person's friends list is still being read. */
  readonly reading: boolean;
  /** The friends list once read, or null while unknown. */
  readonly data: UserFriendsListResult | null;
  readonly isOwnProfile: boolean;
  readonly friendsPlaying?: JSX.Element | undefined;
  readonly recommendedFriends?: JSX.Element | undefined;
};

/**
 * The profile's Friends tab, presentational: the rooms friends are playing
 * in, then the friends list (or its loading, private and empty states), and
 * on the person's own profile the friend suggestions under it.
 */
export function FriendsTabView(props: FriendsTabViewProps): JSX.Element {
  return (
    <StackVertical gap="lg">
      {props.friendsPlaying}
      <Switch>
        <Match when={props.reading}>
          <LoadingState variant="compact" />
        </Match>
        <Match when={props.data?.restricted === true}>
          <EmptyState
            variant="compact"
            icon={LockIcon}
            title={<Trans>Friends list is private</Trans>}
            body={<Trans>This person keeps their friends list private.</Trans>}
          />
        </Match>
        <Match when={(props.data?.friends.length ?? 0) === 0}>
          <EmptyState
            variant="compact"
            icon={FriendsArt}
            title={<Trans>No friends yet</Trans>}
            body={
              props.isOwnProfile ? (
                <Trans>Add friends from search or suggestions below.</Trans>
              ) : (
                <Trans>No visible friends to show.</Trans>
              )
            }
          />
        </Match>
        <Match when={(props.data?.friends.length ?? 0) > 0}>
          <FriendsRowsSection friends={props.data?.friends ?? []} />
        </Match>
      </Switch>
      <Show when={props.isOwnProfile}>{props.recommendedFriends}</Show>
    </StackVertical>
  );
}

function FriendsTabContent(props: {
  readonly userId: string;
  readonly isOwnProfile: boolean;
  readonly friendsPlaying?: JSX.Element | undefined;
  readonly recommendedFriends?: JSX.Element | undefined;
}): JSX.Element {
  const friendsQuery = useUserFriendsList(() => props.userId);
  const region = createMemo(() => queryRegion(friendsQuery(), (val) => val));
  const data = () => {
    const r = region();
    return r.kind === 'ready' ? r.values : null;
  };
  return (
    <FriendsTabView
      reading={region().kind === 'reading'}
      data={data()}
      isOwnProfile={props.isOwnProfile}
      friendsPlaying={props.friendsPlaying}
      recommendedFriends={props.recommendedFriends}
    />
  );
}

function StatsSummary(props: {
  readonly view: UserProfileViewResult | null;
}): JSX.Element {
  const { t } = useLingui();
  return (
    <Show when={props.view}>
      {(view) => (
        <MetricStrip
          aria-label={t`Match stats`}
          metrics={[
            {
              label: <Trans>Matches</Trans>,
              value: String(view().matchesCount ?? 0),
            },
            {
              label: <Trans>Wins</Trans>,
              value: String(view().winsCount ?? 0),
            },
            {
              label: <Trans>Win rate</Trans>,
              value: profileWinRate(view()) ?? NO_MATCHES_YET,
            },
          ]}
        />
      )}
    </Show>
  );
}

function MatchesTabContent(props: {
  readonly canView: boolean;
  readonly matchActivity?: JSX.Element | undefined;
}): JSX.Element {
  return (
    <Show
      when={props.canView}
      fallback={
        <EmptyState
          variant="compact"
          icon={LockIcon}
          title={<Trans>Match history is private</Trans>}
          body={
            <Trans>
              This person restricts who can view their match history.
            </Trans>
          }
        />
      }
    >
      {props.matchActivity ?? (
        <EmptyState
          variant="compact"
          icon={MatchmakingArt}
          title={<Trans>No matches yet</Trans>}
          body={<Trans>Finished matches will appear here.</Trans>}
        />
      )}
    </Show>
  );
}

function StatsTabContent(props: {
  readonly canView: boolean;
  readonly view: UserProfileViewResult | null;
  readonly leaderboard?: JSX.Element | undefined;
}): JSX.Element {
  return (
    <Show
      when={props.canView}
      fallback={
        <EmptyState
          variant="compact"
          icon={LockIcon}
          title={<Trans>Stats are private</Trans>}
          body={<Trans>This person restricts who can view their stats.</Trans>}
        />
      }
    >
      <StackVertical gap="md">
        <StatsSummary view={props.view} />
        {props.leaderboard}
      </StackVertical>
    </Show>
  );
}

function ActivityTabContent(props: {
  readonly userId: string;
  readonly isOwnProfile: boolean;
}): JSX.Element {
  const feed = useUserActivityFeed(() => props.userId);
  const slots = useProfileScreenSlots();
  const canPost = useCan(PERMISSION.profilePostActivity);
  const canDelete = useCan(PERMISSION.profileDeleteActivity, () => ({
    activityAuthorId: props.userId,
  }));
  const feedRegion = createMemo(() => queryRegion(feed.query(), (val) => val));
  const feedData = () => {
    const r = feedRegion();
    return r.kind === 'ready' ? r.values : null;
  };
  return (
    <SocialActivityFeedView
      isOwnProfile={props.isOwnProfile}
      loading={feedRegion().kind === 'reading'}
      restricted={feedData()?.restricted === true}
      items={feedData()?.items ?? []}
      isPosting={feed.isPosting()}
      onCreatePost={
        props.isOwnProfile && canPost() ? feed.createPost : undefined
      }
      onDeletePost={canDelete() ? (id) => void feed.deletePost(id) : undefined}
      art={{
        game: slots.gameArt,
        user: (userId, name) => (
          <UserProfileAvatar profileId={userId} name={name} size="md" />
        ),
      }}
    />
  );
}

function ProfileTabPanel(props: {
  readonly tab: ProfileTabKey;
  readonly profileView: UserProfileViewResult | null;
  readonly activity: JSX.Element;
  readonly friends: JSX.Element;
  readonly matchActivity?: JSX.Element | undefined;
  readonly leaderboard?: JSX.Element | undefined;
}): JSX.Element {
  return (
    <StackHorizontal>
      <StackVertical grow gap="md" paddingTop="lg">
        <Switch>
          <Match when={props.tab === 'activity'}>{props.activity}</Match>
          <Match when={props.tab === 'friends'}>{props.friends}</Match>
          <Match when={props.tab === 'matches'}>
            <MatchesTabContent
              canView={props.profileView?.canViewMatches !== false}
              matchActivity={props.matchActivity}
            />
          </Match>
          <Match when={props.tab === 'stats'}>
            <StatsTabContent
              canView={props.profileView?.canViewStats !== false}
              view={props.profileView}
              leaderboard={props.leaderboard}
            />
          </Match>
        </Switch>
      </StackVertical>
    </StackHorizontal>
  );
}

export type SocialProfileTabsViewProps = {
  readonly activeTab: ProfileTabKey;
  readonly onTabChange: (tab: ProfileTabKey) => void;
  readonly profileView: UserProfileViewResult | null;
  /** The Activity tab's panel, drawn only while that tab is open. */
  readonly activity: JSX.Element;
  /** The Friends tab's panel, drawn only while that tab is open. */
  readonly friends: JSX.Element;
  readonly matchActivity?: JSX.Element | undefined;
  readonly leaderboard?: JSX.Element | undefined;
};

/**
 * A profile's Activity / Friends / Matches / Stats tabs, presentational:
 * the Activity and Friends panels arrive as elements, Matches and Stats are
 * drawn here from the profile view (or locked when it is private).
 * `SocialProfileTabs` wires the panels to the person's feed and friends.
 */
export function SocialProfileTabsView(
  props: SocialProfileTabsViewProps
): JSX.Element {
  const { t } = useLingui();
  const items = (): readonly TabItem<ProfileTabKey>[] => [
    { value: 'activity', label: t`Activity` },
    { value: 'friends', label: t`Friends` },
    { value: 'matches', label: t`Matches` },
    { value: 'stats', label: t`Stats` },
  ];
  return (
    <StackVertical gap="md">
      <Tabs<ProfileTabKey>
        aria-label={t`Profile sections`}
        variant="underline"
        value={props.activeTab}
        onValueChange={(next) => props.onTabChange(next)}
        items={items()}
        testId="profile-tabs"
      >
        {(tab) => (
          <ProfileTabPanel
            tab={tab}
            profileView={props.profileView}
            activity={props.activity}
            friends={props.friends}
            matchActivity={props.matchActivity}
            leaderboard={props.leaderboard}
          />
        )}
      </Tabs>
    </StackVertical>
  );
}

/** {@link SocialProfileTabsView} with its Activity and Friends panels read from sync. */
export function SocialProfileTabs(props: {
  readonly userId: string;
  readonly isOwnProfile: boolean;
  readonly activeTab: ProfileTabKey;
  readonly onTabChange: (tab: ProfileTabKey) => void;
  readonly profileView: UserProfileViewResult | null;
  readonly friendsPlaying?: JSX.Element | undefined;
  readonly recommendedFriends?: JSX.Element | undefined;
  readonly matchActivity?: JSX.Element | undefined;
  readonly leaderboard?: JSX.Element | undefined;
}): JSX.Element {
  return (
    <SocialProfileTabsView
      activeTab={props.activeTab}
      onTabChange={props.onTabChange}
      profileView={props.profileView}
      activity={
        <ActivityTabContent
          userId={props.userId}
          isOwnProfile={props.isOwnProfile}
        />
      }
      friends={
        <FriendsTabContent
          userId={props.userId}
          isOwnProfile={props.isOwnProfile}
          friendsPlaying={props.friendsPlaying}
          recommendedFriends={props.recommendedFriends}
        />
      }
      matchActivity={props.matchActivity}
      leaderboard={props.leaderboard}
    />
  );
}
