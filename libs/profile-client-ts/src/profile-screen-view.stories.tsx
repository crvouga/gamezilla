import { RefusedChangeCard } from '@libs/app-env-client-ts/refused-change-card';
import { withShippedModeration } from '@libs/moderation-client-ts/moderation-story.example';
import { moderationAlias } from '@libs/moderation-shared-ts/alias';
import type { UserProfileViewResult } from '@libs/profile-shared-ts/social-result-queries';
import type { ComponentProps } from '@solidjs/web';
import { createSignal } from 'solid-js';
import { expect, fn, userEvent, within } from 'storybook/test';
import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import { ProfileScreenView } from './profile-screen-view';
import {
  STORY_NEW_PROFILE_VIEW,
  STORY_PROFILE_VIEW,
  type StoryFeed,
  type StoryFriendsTab,
  StorySocialTabs,
} from './profile-social-story.example';
import {
  STORY_FRIEND_COUNT,
  STORY_IDENTITY,
  StoryFriendsActions,
  StoryFriendsCount,
  StoryFriendsPlaying,
  StoryFriendsStats,
} from './profile-story.example';
import type { ProfileTabKey } from './social-profile-tabs-view';

const meta = {
  id: 'screens-profile-tab',
  title: 'Screens/Profile/Profile',
  component: ProfileScreenView,
  tags: ['autodocs'],
  decorators: [withShippedModeration],
  parameters: {
    appRouter: true,
    controls: {
      exclude: [
        'identity',
        'usernameChange',
        'notice',
        'friendsStats',
        'friendsCount',
        'friendsActions',
        'friendsPlaying',
      ],
    },
  },
  args: {
    status: 'ready',
    identity: STORY_IDENTITY,
    standInName: null,
    usernameChange: null,
    onChangeAvatar: fn(),
    onEditProfile: fn(),
    onOpenSettings: fn(),
    onChooseUsername: fn(),
    onRetry: fn(),
  },
  render: (args) => (
    <ProfileScreenView
      {...args}
      friendsPlaying={<StoryFriendsPlaying />}
      friendsStats={<StoryFriendsStats count={STORY_FRIEND_COUNT} />}
      friendsCount={<StoryFriendsCount count={STORY_FRIEND_COUNT} />}
      friendsActions={<StoryFriendsActions />}
    />
  ),
} satisfies Meta<typeof ProfileScreenView>;
export default meta;
type Story = StoryObj<typeof meta>;

/**
 * The person's own profile: avatar, name, Edit profile, the rooms friends
 * are playing in now (each by its tile, who is there, and one Join), the
 * friends row with their faces, and the way to Settings. On a wide screen
 * the identity is a band across the top, the rooms the main column, and
 * Friends and Settings the rail beside it.
 */
export const Ready: Story = {};

export const NoFriends: Story = {
  render: (args) => (
    <ProfileScreenView
      {...args}
      friendsStats={<StoryFriendsStats count={0} />}
      friendsCount={<StoryFriendsCount count={0} />}
      friendsActions={<StoryFriendsActions />}
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    for (const name of [/All friends/, /Find friends/, /^Settings/]) {
      const row = canvas.getByRole('button', { name });
      const image = row.querySelector('img');
      if (!image) throw new Error('Missing destination artwork');
      await image.decode();
      await expect(image.width).toBe(32);
      await expect(image).toHaveAttribute('alt', '');
    }
  },
};

/**
 * The username is no longer allowed: others see a stable stand-in name until
 * the person chooses a new username, and the profile says so.
 */
export const StandInName: Story = {
  args: {
    identity: { ...STORY_IDENTITY, username: 'support_staff' },
    standInName: moderationAlias(STORY_IDENTITY.profileId),
  },
};

/** The profile row has not been read yet: a placeholder holds the name's place. */
export const Loading: Story = { args: { status: 'loading', identity: null } };

/** The first sync failed with nothing cached; retry asks for the data again. */
export const Failed: Story = {
  args: {
    status: 'failed',
    identity: { ...STORY_IDENTITY, username: null, avatarConfig: null },
  },
};

/** A profile composed without the friends sub has no friends row: a real state. */
export const WithoutFriendsSlots: Story = {
  render: (args) => <ProfileScreenView {...args} />,
};

/** A synthetic account's name carries the server-controlled Bot badge. */
export const Bot: Story = {
  args: {
    identity: { ...STORY_IDENTITY, username: 'helper_bot', isBot: true },
  },
};

/** A username change is still being shared with the server. */
export const UsernameChangeSharing: Story = {
  args: { usernameChange: { status: 'pending', online: true } },
};

/** Offline, the username change waits for the connection to return. */
export const UsernameChangeOffline: Story = {
  args: { usernameChange: { status: 'pending', online: false } },
};

/** The server refused the username change; the person can choose another. */
export const UsernameChangeRefused: Story = {
  args: { usernameChange: { status: 'rejected', code: 'USERNAME_TAKEN' } },
};

/** An avatar change that showed at once and was then refused is told here. */
export const RefusedAvatarChange: Story = {
  render: (args) => (
    <ProfileScreenView
      {...args}
      notice={
        <RefusedChangeCard
          refusal={{
            mutationId: '3b9f0c2e-0000-4000-8000-000000000001',
            mutationName: 'patchAvatar',
            code: 'FORBIDDEN',
            message: 'Forbidden',
            meta: null,
          }}
          onDismiss={() => undefined}
        />
      }
      friendsPlaying={<StoryFriendsPlaying />}
      friendsStats={<StoryFriendsStats count={STORY_FRIEND_COUNT} />}
      friendsCount={<StoryFriendsCount count={STORY_FRIEND_COUNT} />}
      friendsActions={<StoryFriendsActions />}
    />
  ),
};

/** Long names truncate to one line instead of widening the identity column. */
export const LongName: Story = {
  args: {
    identity: {
      ...STORY_IDENTITY,
      username: 'a_really_long_username_that_keeps_going',
    },
  },
  render: (args) => (
    <ProfileScreenView
      {...args}
      friendsStats={<StoryFriendsStats count={1284} />}
      friendsCount={<StoryFriendsCount count={1284} />}
      friendsActions={<StoryFriendsActions />}
    />
  ),
};

export const QuickActions: Story = {
  play: async ({ args, canvasElement }) => {
    const page = within(canvasElement);
    await expect(
      page.queryByRole('button', { name: 'Browse spaces' })
    ).not.toBeInTheDocument();
    await userEvent.click(page.getByRole('button', { name: 'Change avatar' }));
    await expect(args.onChangeAvatar).toHaveBeenCalledOnce();
  },
};

/** Edit profile opens the editor menu. */
export const OpenEditProfile: Story = {
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByText('Edit profile'));
    await expect(args.onEditProfile).toHaveBeenCalledOnce();
  },
};

type ProfileArgs = ComponentProps<typeof ProfileScreenView>;

function SocialProfile(props: {
  readonly args: ProfileArgs;
  readonly tab?: ProfileTabKey;
  readonly view: UserProfileViewResult | null;
  readonly friendCount?: number;
  readonly feed?: StoryFeed;
  readonly friends?: StoryFriendsTab;
}) {
  const [tab, setTab] = createSignal<ProfileTabKey>(
    () => props.tab ?? 'activity'
  );
  const count = () => props.friendCount ?? STORY_FRIEND_COUNT;
  return (
    <ProfileScreenView
      {...props.args}
      profileView={props.view}
      friendsCount={<StoryFriendsCount count={count()} />}
      friendsStats={<StoryFriendsStats count={count()} />}
      friendsActions={<StoryFriendsActions />}
      onSelectTab={setTab}
      tabsContent={
        <StorySocialTabs
          activeTab={tab()}
          onTabChange={setTab}
          isOwnProfile
          profileView={props.view}
          feed={props.feed}
          friends={props.friends}
          friendsPlaying={count() > 0 ? <StoryFriendsPlaying /> : undefined}
        />
      }
    />
  );
}

const SOCIAL_ARGS = {
  onOpenFriends: fn(),
  onOpenPrivacy: fn(),
  onShareProfile: fn(),
};

/**
 * `/profile` as a signed-in person sees it: the identity band with their
 * display name, bio, location and play-style badges, favorite games and
 * interests, and the Friends / Matches / Win rate counts; Edit profile,
 * Privacy and Share; then the Activity tab: the status composer over a
 * day-grouped timeline of posts, matches, new friends and spaces.
 */
export const Social: Story = {
  args: SOCIAL_ARGS,
  render: (args) => <SocialProfile args={args} view={STORY_PROFILE_VIEW} />,
};

/** A brand-new account: nothing filled in, no friends, and an empty activity feed. */
export const SocialFirstRun: Story = {
  args: SOCIAL_ARGS,
  render: (args) => (
    <SocialProfile
      args={args}
      view={STORY_NEW_PROFILE_VIEW}
      friendCount={0}
      feed={{ items: [] }}
    />
  ),
};

/** The social profile and the activity feed are still being read. */
export const SocialLoading: Story = {
  args: SOCIAL_ARGS,
  render: (args) => (
    <SocialProfile args={args} view={null} feed={{ loading: true }} />
  ),
};

/** A private account says so in its badges; its owner still sees everything. */
export const SocialPrivateAccount: Story = {
  args: SOCIAL_ARGS,
  render: (args) => (
    <SocialProfile
      args={args}
      view={{ ...STORY_PROFILE_VIEW, isPrivateAccount: true }}
    />
  ),
};

/** A bio at its full length wraps inside the identity band. */
export const SocialLongBio: Story = {
  args: SOCIAL_ARGS,
  render: (args) => (
    <SocialProfile
      args={args}
      view={{
        ...STORY_PROFILE_VIEW,
        displayName: 'Avery Alexandra Chen-Montgomery',
        bio: 'Weekend chess player and weeknight puzzle solver. I play mostly blitz and rapid, love a long endgame, and am always happy to teach a newcomer the ropes. Ping me for a game of connect four, a hand of hearts, or a co-op run any evening after seven.',
        locationLabel: 'Saint-Jean-sur-Richelieu, Quebec, Canada',
        favoriteGames: ['Chess', 'Connect four', 'Hearts', 'Word tiles'],
        interests: ['blitz', 'endgames', 'puzzles', 'weekend tournaments'],
      }}
    />
  ),
};

/**
 * The Friends tab: the rooms friends are playing in now over the friends
 * list, each row their face, name and display name.
 */
export const SocialFriendsTab: Story = {
  args: SOCIAL_ARGS,
  render: (args) => (
    <SocialProfile args={args} view={STORY_PROFILE_VIEW} tab="friends" />
  ),
};

/** The Friends tab with no friends yet points at search and suggestions. */
export const SocialFriendsTabEmpty: Story = {
  args: SOCIAL_ARGS,
  render: (args) => (
    <SocialProfile
      args={args}
      view={STORY_NEW_PROFILE_VIEW}
      tab="friends"
      friendCount={0}
      friends={{ data: { restricted: false, total: 0, friends: [] } }}
    />
  ),
};

/** The Friends tab while the list is still being read. */
export const SocialFriendsTabLoading: Story = {
  args: SOCIAL_ARGS,
  render: (args) => (
    <SocialProfile
      args={args}
      view={STORY_PROFILE_VIEW}
      tab="friends"
      friends={{ reading: true, data: null }}
    />
  ),
};

/** The Stats tab: matches, wins and win rate summed up in three cards. */
export const SocialStatsTab: Story = {
  args: SOCIAL_ARGS,
  render: (args) => (
    <SocialProfile args={args} view={STORY_PROFILE_VIEW} tab="stats" />
  ),
};

/** Pressing the Win rate count in the identity band opens the Stats tab. */
export const SocialOpenStatsFromCounts: Story = {
  args: SOCIAL_ARGS,
  render: (args) => <SocialProfile args={args} view={STORY_PROFILE_VIEW} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByText('Win rate'));
    await expect(
      await canvas.findByRole('tab', { name: 'Stats', selected: true })
    ).toBeVisible();
  },
};
