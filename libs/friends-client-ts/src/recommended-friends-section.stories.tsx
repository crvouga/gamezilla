import type { RecommendedFriend } from '@libs/friends-shared-ts/recommended-friends-query';
import { withShippedModeration } from '@libs/moderation-client-ts/moderation-story.example';
import { writtenText } from '@libs/moderation-shared-ts/user-written';
import { ProfileScreenView } from '@libs/profile-client-ts/profile-screen-view';
import {
  STORY_NEW_PROFILE_VIEW,
  STORY_PROFILE_VIEW,
  type StoryFriendsTab,
  StorySocialTabs,
} from '@libs/profile-client-ts/profile-social-story.example';
import {
  STORY_FRIEND_COUNT,
  STORY_IDENTITY,
  StoryFriendsCount,
  StoryFriendsPlaying,
} from '@libs/profile-client-ts/profile-story.example';
import type { ProfileTabKey } from '@libs/profile-client-ts/social-profile-tabs-view';
import { serializeDefaultAvatarConfig } from '@libs/profile-shared-ts/avatar-config';
import type { UserProfileViewResult } from '@libs/profile-shared-ts/social-result-queries';
import type { JSX } from '@solidjs/web';
import { createSignal } from 'solid-js';
import { expect, fn, userEvent, within } from 'storybook/test';
import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import { RecommendedFriendsView } from './recommended-friends-section';

function suggestion(
  suffix: string,
  username: string,
  reasons: RecommendedFriend['reasons']
): RecommendedFriend {
  const userId = `5a1e0000-0000-4000-8000-0000000000${suffix}`;
  return {
    userId,
    username: writtenText('username', username),
    avatarConfig: serializeDefaultAvatarConfig(userId),
    distanceKm: null,
    mutualFriendsCount: 0,
    score: 0,
    reasons,
  };
}

const PEOPLE: readonly RecommendedFriend[] = [
  suggestion('20', 'quinn', [
    { code: 'mutual_friends', count: 4 },
    { code: 'played_together' },
  ]),
  suggestion('21', 'dana_r', [
    {
      code: 'same_city',
      label: writtenText('placeName', 'Portland') ?? undefined,
    },
    { code: 'nearby', count: 8 },
  ]),
  suggestion('22', 'lee_wins', [
    { code: 'mutual_friends', count: 1 },
    { code: 'shared_space' },
    { code: 'same_play_style' },
  ]),
  suggestion('23', 'harper_k', [
    { code: 'nearby', count: 8 },
    { code: 'mutual_friends', count: 2 },
  ]),
];

function OwnFriendsTab(props: {
  readonly suggestions: JSX.Element;
  readonly view: UserProfileViewResult;
  readonly friendCount: number;
  readonly friends?: StoryFriendsTab;
}): JSX.Element {
  const [tab, setTab] = createSignal<ProfileTabKey>('friends');
  return (
    <ProfileScreenView
      status="ready"
      identity={STORY_IDENTITY}
      standInName={null}
      usernameChange={null}
      profileView={props.view}
      friendsCount={<StoryFriendsCount count={props.friendCount} />}
      onSelectTab={setTab}
      onOpenFriends={fn()}
      onOpenPrivacy={fn()}
      onShareProfile={fn()}
      tabsContent={
        <StorySocialTabs
          activeTab={tab()}
          onTabChange={setTab}
          isOwnProfile
          profileView={props.view}
          friends={props.friends}
          friendsPlaying={
            props.friendCount > 0 ? <StoryFriendsPlaying /> : undefined
          }
          recommendedFriends={props.suggestions}
        />
      }
      onChangeAvatar={fn()}
      onEditProfile={fn()}
      onOpenSettings={fn()}
      onChooseUsername={fn()}
      onRetry={fn()}
    />
  );
}

const meta = {
  id: 'screens-profile-friends-tab',
  title: 'Screens/Profile/Own friends tab',
  component: RecommendedFriendsView,
  tags: ['autodocs'],
  decorators: [withShippedModeration],
  parameters: {
    appRouter: true,
    controls: { exclude: ['people', 'sentIds'] },
  },
  args: {
    people: PEOPLE,
    sentIds: new Set<string>(),
    onOpen: fn(),
    onAdd: fn(),
  },
  render: (args) => (
    <OwnFriendsTab
      suggestions={<RecommendedFriendsView {...args} />}
      view={STORY_PROFILE_VIEW}
      friendCount={STORY_FRIEND_COUNT}
    />
  ),
} satisfies Meta<typeof RecommendedFriendsView>;
export default meta;
type Story = StoryObj<typeof meta>;

/**
 * The person's own Friends tab: the rooms friends are playing in, their
 * friends, then "People you may know", each suggestion with why (mutual
 * friends, played together, same city, a shared game) and Add.
 */
export const WithSuggestions: Story = {};

/** A request already sent from a suggestion shows Request sent, disabled. */
export const SuggestionRequested: Story = {
  args: { sentIds: new Set([PEOPLE[0]?.userId ?? '']) },
};

/** No friends yet: the empty state points at the suggestions under it. */
export const NoFriendsYet: Story = {
  render: (args) => (
    <OwnFriendsTab
      suggestions={<RecommendedFriendsView {...args} />}
      view={STORY_NEW_PROFILE_VIEW}
      friendCount={0}
      friends={{ data: { restricted: false, total: 0, friends: [] } }}
    />
  ),
};

/** Add friend on a suggestion sends the request. */
export const AddSuggestion: Story = {
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      await canvas.findByTestId(
        `recommended-friend-add-${PEOPLE[0]?.userId ?? ''}`
      )
    );
    await expect(args.onAdd).toHaveBeenCalledWith(PEOPLE[0]?.userId);
  },
};
