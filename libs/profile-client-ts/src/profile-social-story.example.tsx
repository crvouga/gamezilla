import { writtenText } from '@libs/moderation-shared-ts/user-written';
import {
  createDefaultAvatarConfig,
  serializeDefaultAvatarConfig,
} from '@libs/profile-shared-ts/avatar-config';
import type {
  ActivityFeedItem,
  UserFriendEntry,
  UserFriendsListResult,
  UserProfileViewResult,
} from '@libs/profile-shared-ts/social-result-queries';
import { MonogramTile } from '@pkgs/ui-root-client-ts/monogram-tile';
import type { JSX } from '@solidjs/web';
import { DeviceAvatar } from './device-avatar';
import {
  STORY_FRIENDS,
  STORY_PROFILE_ID,
  storyFriend,
} from './profile-story.example';
import type { ActivityArt } from './social-activity-entry';
import { SocialActivityFeedView } from './social-activity-feed-view';
import {
  FriendsTabView,
  type ProfileTabKey,
  SocialProfileTabsView,
} from './social-profile-tabs-view';

export const STORY_PROFILE_VIEW: UserProfileViewResult = {
  userId: STORY_PROFILE_ID,
  username: writtenText('username', 'avery'),
  locationLabel: writtenText('placeName', 'Portland, Oregon, US'),
  playStyle: 'social',
  joinedAt: '2023-11-02T18:00:00.000Z',
  friendsCount: STORY_FRIENDS.length,
  mutualFriendsCount: 0,
  matchesCount: 48,
  winsCount: 27,
  distanceKm: null,
  isPrivateAccount: false,
  canViewProfile: true,
  canViewActivity: true,
  canViewFriends: true,
  canViewMatches: true,
  canViewStats: true,
  canViewPresence: true,
  canSendFriendRequest: false,
  canInviteToSpace: false,
};

export const STORY_NEW_PROFILE_VIEW: UserProfileViewResult = {
  ...STORY_PROFILE_VIEW,
  locationLabel: null,
  playStyle: null,
  friendsCount: 0,
  matchesCount: 0,
  winsCount: 0,
};

export function storyActivityItem(
  partial: Partial<ActivityFeedItem> &
    Pick<ActivityFeedItem, 'id' | 'kind' | 'createdAt'>
): ActivityFeedItem {
  return {
    targetKey: partial.id,
    lessonId: null,
    puzzleTitle: null,
    gameId: null,
    matchResult: null,
    relatedUserId: null,
    relatedUsername: null,
    spaceId: null,
    spaceTitle: null,
    reactions: [],
    myReaction: null,
    ...partial,
  };
}

export function storyActivity(): readonly ActivityFeedItem[] {
  return [
    storyActivityItem({
      id: 'match:0f6a0000-0000-4000-8000-000000000002',
      kind: 'match',
      createdAt: '2023-11-14T19:10:00.000Z',
      gameId: 'strategy-game',
      matchResult: 'won',
    }),
    storyActivityItem({
      id: 'match:0f6a0000-0000-4000-8000-000000000003',
      kind: 'match',
      createdAt: '2023-11-14T18:40:00.000Z',
      gameId: 'strategy-game',
      matchResult: 'lost',
    }),
    storyActivityItem({
      id: 'friendship:0f6a0000-0000-4000-8000-000000000004',
      kind: 'friendship',
      createdAt: '2023-11-13T21:00:00.000Z',
      relatedUserId: storyFriend('priya_k').id,
      relatedUsername: writtenText('username', 'priya_k'),
    }),
    storyActivityItem({
      id: 'space_joined:0f6a0000-0000-4000-8000-000000000005',
      kind: 'space_joined',
      createdAt: '2023-11-13T19:30:00.000Z',
      spaceId: '5bace000-0000-4000-8000-000000000010',
      spaceTitle: writtenText('spaceTitle', 'Friday chess'),
    }),
    storyActivityItem({
      id: 'puzzle:0f6a0000-0000-4000-8000-000000000006',
      kind: 'puzzle',
      createdAt: '2023-11-11T17:15:00.000Z',
      gameId: 'box-pusher',
      puzzleTitle: writtenText('puzzleTitle', 'Warehouse One'),
    }),
  ];
}

export const STORY_ACTIVITY_ART: ActivityArt = {
  game: (gameId) => <MonogramTile name={gameId} seed={gameId} size="md" />,
  user: (userId, name) => (
    <DeviceAvatar
      avatarConfig={createDefaultAvatarConfig(userId)}
      seedFallback={userId}
      name={name}
      size="md"
    />
  ),
};

export function storyProfileFriends(mutual: boolean): UserFriendEntry[] {
  return STORY_FRIENDS.map((friend, index) => ({
    userId: friend.id,
    username: writtenText('username', friend.name),
    avatarConfig: serializeDefaultAvatarConfig(friend.id),
    isMutual: mutual && index % 2 === 0,
    relation: 'friend',
    liveSpaceId: null,
    liveSpaceTitle: null,
  }));
}

export type StoryFeed = {
  readonly loading?: boolean;
  readonly restricted?: boolean;
  readonly items?: readonly ActivityFeedItem[];
};

export type StoryFriendsTab = {
  readonly reading?: boolean;
  readonly data?: UserFriendsListResult | null;
};

export function StorySocialTabs(props: {
  readonly activeTab: ProfileTabKey;
  readonly onTabChange: (tab: ProfileTabKey) => void;
  readonly isOwnProfile: boolean;
  readonly profileView: UserProfileViewResult | null;
  readonly feed?: StoryFeed | undefined;
  readonly friends?: StoryFriendsTab | undefined;
  readonly friendsPlaying?: JSX.Element | undefined;
  readonly recommendedFriends?: JSX.Element | undefined;
  readonly matchActivity?: JSX.Element | undefined;
  readonly leaderboard?: JSX.Element | undefined;
}): JSX.Element {
  const othersFriends = (): UserFriendEntry[] =>
    storyProfileFriends(!props.isOwnProfile).filter(
      (friend) => friend.username !== props.profileView?.username
    );
  return (
    <SocialProfileTabsView
      activeTab={props.activeTab}
      onTabChange={props.onTabChange}
      profileView={props.profileView}
      activity={
        <SocialActivityFeedView
          isOwnProfile={props.isOwnProfile}
          loading={props.feed?.loading ?? false}
          restricted={props.feed?.restricted ?? false}
          items={props.feed?.items ?? storyActivity()}
          art={STORY_ACTIVITY_ART}
        />
      }
      friends={
        <FriendsTabView
          reading={props.friends?.reading ?? false}
          data={
            props.friends?.data === undefined
              ? {
                  restricted: false,
                  total: othersFriends().length,
                  friends: othersFriends(),
                }
              : props.friends.data
          }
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
