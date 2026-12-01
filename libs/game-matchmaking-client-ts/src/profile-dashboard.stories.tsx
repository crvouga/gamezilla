import { withShippedModeration } from '@libs/moderation-client-ts/moderation-story.example';
import { ProfileScreenView } from '@libs/profile-client-ts/profile-screen-view';
import {
  STORY_FRIEND_COUNT,
  STORY_IDENTITY,
  StoryFriendsActions,
  StoryFriendsCount,
  StoryFriendsPlaying,
  StoryFriendsStats,
} from '@libs/profile-client-ts/profile-story.example';
import { expect, fn, within } from 'storybook/test';
import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import {
  EmptyMatchActivity,
  PopulatedMatchActivity,
} from './profile-match-activity.example';
import {
  EmptyMatchLeaderboard,
  PopulatedMatchLeaderboard,
} from './profile-match-leaderboard.example';

const meta = {
  id: 'screens-profile-dashboard',
  title: 'Screens/Profile/Player dashboard',
  component: ProfileScreenView,
  tags: ['autodocs'],
  decorators: [withShippedModeration],
  parameters: { appRouter: true },
  args: {
    status: 'ready',
    identity: { ...STORY_IDENTITY, username: 'mika' },
    standInName: null,
    usernameChange: null,
    onChangeAvatar: fn(),
    onEditProfile: fn(),
    onOpenSettings: fn(),
    onChooseUsername: fn(),
    onRetry: fn(),
  },
} satisfies Meta<typeof ProfileScreenView>;
export default meta;
type Story = StoryObj<typeof meta>;

/** An established player's own results, opponents and friends in one dashboard. */
export const Populated: Story = {
  render: (args) => (
    <ProfileScreenView
      {...args}
      friendsStats={<StoryFriendsStats count={STORY_FRIEND_COUNT} />}
      friendsCount={<StoryFriendsCount count={STORY_FRIEND_COUNT} />}
      friendsActions={<StoryFriendsActions />}
      friendsPlaying={<StoryFriendsPlaying />}
      matchActivity={<PopulatedMatchActivity />}
      leaderboard={<PopulatedMatchLeaderboard />}
    />
  ),
  play: async ({ canvasElement }) => {
    const page = within(canvasElement);
    await expect(
      page.getByTestId('profile-matches-finished')
    ).toHaveTextContent('12');
    await expect(page.getByTestId('profile-standing-mika')).toHaveTextContent(
      '7 wins'
    );
    await expect(
      page.getByTestId('profile-match-activity-feed')
    ).toHaveTextContent('Battleship');
  },
};

/** A new player's empty match record keeps profile actions about them. */
export const FirstVisit: Story = {
  args: {
    identity: {
      ...STORY_IDENTITY,
      username: 'crvouga',
      joinedAt: '2026-10-01T00:00:00.000Z',
    },
  },
  render: (args) => (
    <ProfileScreenView
      {...args}
      friendsStats={<StoryFriendsStats count={0} />}
      friendsCount={<StoryFriendsCount count={0} />}
      friendsActions={<StoryFriendsActions />}
      matchActivity={<EmptyMatchActivity />}
      leaderboard={<EmptyMatchLeaderboard />}
    />
  ),
  play: async ({ canvasElement }) => {
    const page = within(canvasElement);
    await expect(
      page.getByTestId('profile-match-activity-empty')
    ).toBeInTheDocument();
    await expect(
      page.getByTestId('profile-leaderboard-empty')
    ).toBeInTheDocument();
    const edit = page.getByRole('button', { name: 'Edit profile' });
    const avatar = page.getByRole('button', { name: 'Change avatar' });
    await expect(avatar).toBeEnabled();
    // regression: profile-actions-displace-match-record
    await expect(
      page.queryByRole('heading', { name: 'Quick actions' })
    ).toBeNull();
    const stats = page.getByRole('heading', { name: 'Match stats' });
    await expect(edit.getBoundingClientRect().bottom).toBeLessThanOrEqual(
      stats.getBoundingClientRect().top
    );
    await expect(avatar.getBoundingClientRect().bottom).toBeLessThanOrEqual(
      stats.getBoundingClientRect().top
    );
  },
};
