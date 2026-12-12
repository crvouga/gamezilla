import { withShippedModeration } from '@libs/moderation-client-ts/moderation-story.example';
import { markWritten } from '@libs/moderation-shared-ts/user-written';
import { ProfileScreenView } from '@libs/profile-client-ts/profile-screen-view';
import {
  STORY_FRIEND_COUNT,
  STORY_IDENTITY,
  StoryFriendsActions,
  StoryFriendsCount,
  StoryFriendsPlaying,
  StoryFriendsStats,
} from '@libs/profile-client-ts/profile-story.example';
import type { ComponentProps, JSX } from '@solidjs/web';
import { expect, fn, within } from 'storybook/test';
import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import {
  EMPTY_ACTIVITY,
  POPULATED_ACTIVITY,
} from './profile-match-activity.example';
import { ProfileMatchActivityView } from './profile-match-activity-view';
import {
  EmptyMatchLeaderboard,
  PopulatedMatchLeaderboard,
} from './profile-match-leaderboard.example';

const meta = {
  id: 'screens-profile-dashboard',
  title: 'Screens/Profile/Player dashboard',
  component: ProfileMatchActivityView,
  tags: ['autodocs'],
  decorators: [withShippedModeration],
  parameters: { appRouter: true },
  args: { state: POPULATED_ACTIVITY, onRetry: fn() },
} satisfies Meta<typeof ProfileMatchActivityView>;
export default meta;
type Story = StoryObj<typeof meta>;

function Dashboard(props: {
  readonly activity: ComponentProps<typeof ProfileMatchActivityView>;
  readonly identity: ComponentProps<typeof ProfileScreenView>['identity'];
  readonly friendCount: number;
  readonly playing: boolean;
  readonly leaderboard: JSX.Element;
}): JSX.Element {
  return (
    <ProfileScreenView
      status="ready"
      identity={props.identity}
      standInName={null}
      usernameChange={null}
      friendsStats={<StoryFriendsStats count={props.friendCount} />}
      friendsCount={<StoryFriendsCount count={props.friendCount} />}
      friendsActions={<StoryFriendsActions />}
      friendsPlaying={props.playing ? <StoryFriendsPlaying /> : undefined}
      matchActivity={<ProfileMatchActivityView {...props.activity} />}
      leaderboard={props.leaderboard}
      onChangeAvatar={fn()}
      onEditProfile={fn()}
      onOpenSettings={fn()}
      onChooseUsername={fn()}
      onRetry={fn()}
    />
  );
}

/** An established player's own results, opponents and friends in one dashboard. */
export const Populated: Story = {
  render: (args) => (
    <Dashboard
      activity={args}
      identity={{
        ...STORY_IDENTITY,
        username: markWritten('username', 'mika'),
      }}
      friendCount={STORY_FRIEND_COUNT}
      playing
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
  args: { state: EMPTY_ACTIVITY },
  render: (args) => (
    <Dashboard
      activity={args}
      identity={{
        ...STORY_IDENTITY,
        username: markWritten('username', 'crvouga'),
        joinedAt: '2026-10-01T00:00:00.000Z',
      }}
      friendCount={0}
      playing={false}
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
